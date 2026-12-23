import asyncio
import logging
import os
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import library
from .accounts import access_owner, accounts
from .config import database_target, redis_target
from .database import Database
from .deepseek import DeepSeekPlanner, Identification, identify
from .models import Garment, GarmentFields, Request, Result
from .providers import (
    IdentificationRequest,
    NotSent,
    PlanRequest,
    ProviderFailure,
    Providers,
    TryOn,
    jpeg,
    seedream_body,
)
from .styling import SAMPLES, InvalidPlan, Planner, StaleInventory, recommend, rules

ROOT = Path(__file__).resolve().parent.parent
DISABLED = Providers()


def create_app(
    path: Path | str,
    planner: Planner = rules,
    *,
    providers: Providers = DISABLED,
    mock_sms: bool = False,
    import_phone: str | None = None,
    media_dir: Path | None = None,
    redis_url: str | None = None,
) -> FastAPI:
    db = Database(path)
    if media_dir:
        db.media = media_dir

    async def periodic_cleanup():
        while True:
            await asyncio.sleep(300)
            try:
                await asyncio.to_thread(library.cleanup, db)
            except Exception:
                logging.getLogger("uvicorn.error").exception("Library cleanup failed")

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        db.initialize()
        await asyncio.to_thread(library.cleanup, db)
        cleanup_task = asyncio.create_task(periodic_cleanup())
        try:
            yield
        finally:
            cleanup_task.cancel()
            with suppress(asyncio.CancelledError):
                await cleanup_task
            if db.engine:
                db.engine.dispose()

    api = FastAPI(title="OOTD", version="0.1.0", lifespan=lifespan)
    api.add_middleware(
        CORSMiddleware,
        allow_origin_regex=r"http://(127\.0\.0\.1|localhost)(:\d+)?",
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "X-OOTD-Client"],
        allow_credentials=True,
    )

    @api.middleware("http")
    async def local_development(request, call_next):
        if mock_sms and (
            not request.client
            or request.client.host not in {"127.0.0.1", "::1", "testclient"}
            or request.url.hostname not in {"localhost", "127.0.0.1", "::1", "testserver"}
        ):
            return Response(status_code=403)
        result = await call_next(request)
        if request.url.path.startswith("/v1/"):
            result.headers["Cache-Control"] = "no-store"
        return result

    owner = access_owner(db, mock_sms)
    api.include_router(accounts(db, owner, mock_sms, import_phone, redis_url))
    api.include_router(library.routes(db, owner))

    Owner = Annotated[str, Depends(owner)]

    @api.exception_handler(RequestValidationError)
    async def invalid_request(_, exc):
        # FastAPI's default validation response may echo uploaded image data.
        return JSONResponse(status_code=422, content={"detail": "请求参数不符合要求"})

    @api.exception_handler(ProviderFailure)
    async def provider_error(request, exc):
        messages = {
            "no_search": "本次未取得可核实的联网来源。查天气请写明城市和日期，也可以关闭联网后直接提供气温。",
            "network_denied": "系统禁止后端联网。请在普通 Windows 环境启动 OOTD AI。请求未发出。",
            "unreachable": "后端无法连接模型服务，请检查网络与证书。请求未发出。",
            "interrupted": "连接中断，可能已计费。请先核对用量。",
            "auth": "服务商拒绝访问，请检查后端密钥和模型权限。",
            "balance": "服务商提示余额不足，请检查账户余额。",
            "rate": "服务商限制了请求频率或额度，请稍后再试。",
            "model": "服务商未找到指定模型，请检查后端模型配置。",
            "rejected": "服务商拒绝了请求参数，请检查模型配置和输入内容。",
            "upstream": "模型服务暂时不可用，请先核对用量。",
            "ark_limit": "火山方舟的用量设置已达上限，请检查开通管理中的用量限制。",
            "ark_quota": "火山方舟的模型额度不足，请在方舟控制台检查可用额度。",
            "ark_closed": "火山方舟未开通此模型，请检查 Seedream 5.0 Flash 的开通状态。",
            "ark_input": "火山方舟未接受参考图或描述，请检查图片内容并裁掉无关信息。",
            "ark_output": "火山方舟未返回可展示的图片，请先核对用量。",
        }
        safe_code = exc.code if exc.code in messages else "invalid_response"
        logging.getLogger("uvicorn.error").warning(
            "Model request failed: %s %s", request.url.path, safe_code
        )
        return JSONResponse(
            status_code=502,
            content={"detail": messages.get(exc.code, "模型返回内容无法解析，请先核对用量。")},
        )

    @api.get("/v1/capabilities")
    def capabilities(user: Owner):
        return {
            "deepseek": providers.deepseek is not None,
            "seedream": providers.seedream is not None,
        }

    def invoke(user: str, request_id: str, provider: str, send, body: dict):
        if not db.reserve(user, request_id, provider):
            raise HTTPException(429, "该请求已提交，本次没有再次调用模型。")
        try:
            return send(body)
        except NotSent:
            db.release_unsent(user, request_id)
            raise

    @api.post("/v1/garments/identify")
    def recognize(
        payload: IdentificationRequest, user: Owner, response: Response
    ) -> Identification:
        if not providers.deepseek:
            raise HTTPException(503, "未启用 DeepSeek")
        response.headers["Cache-Control"] = "no-store"
        try:
            image = jpeg(payload.image)
        except ValueError as exc:
            raise HTTPException(422, "请使用清晰的单品照片") from exc
        try:
            return identify(
                lambda body: invoke(user, payload.requestId, "deepseek", providers.deepseek, body),
                image,
            )
        except InvalidPlan as exc:
            raise HTTPException(502, "未能识别单品，请手动填写。") from exc

    @api.post("/v1/ai/outfits", response_model_exclude_none=True)
    def model_outfits(payload: PlanRequest, user: Owner) -> Result:
        if not providers.deepseek:
            raise HTTPException(503, "未启用 DeepSeek")

        def complete(body: dict):
            return invoke(user, payload.requestId, "deepseek", providers.deepseek, body)

        return plan(payload.query, user, DeepSeekPlanner(complete))

    @api.post("/v1/try-ons")
    def try_on(payload: TryOn, user: Owner, response: Response):
        if not providers.seedream:
            raise HTTPException(503, "未启用 Seedream")
        try:
            body = seedream_body(payload, db.list_items(user))
        except ValueError as exc:
            raise HTTPException(422, "参考图无效或衣橱已变更") from exc
        response.headers["Cache-Control"] = "no-store"
        return {"image": invoke(user, payload.requestId, "seedream", providers.seedream, body)}

    @api.get("/health")
    def health():
        with db.connection() as conn:
            conn.execute("SELECT 1 FROM guests LIMIT 1")
        return {"status": "ok"}

    @api.get("/v1/garments")
    def list_items(user: Owner) -> list[Garment]:
        return db.list_items(user)

    @api.get("/v1/garments/{key}")
    def get_item(key: str, user: Owner) -> Garment:
        item = db.get(user, key)
        if not item:
            raise HTTPException(404, "衣物不存在")
        return item

    @api.post("/v1/garments", status_code=201)
    def create_item(item: Garment, user: Owner) -> Garment:
        if not item.id.startswith(("photo-", "item-")):
            raise HTTPException(422, "自定义衣物编号须以 photo- 或 item- 开头")
        if not db.create(user, item):
            raise HTTPException(409, "衣物编号已存在")
        return item

    @api.put("/v1/garments/{key}")
    def edit_item(key: str, fields: GarmentFields, user: Owner) -> Garment:
        if key in {x.id for x in SAMPLES}:
            raise HTTPException(409, "测试样品仅支持移出，不能更改预设图片对应的资料")
        if not db.edit(user, key, fields):
            raise HTTPException(404, "衣物不存在")
        return Garment(id=key, **fields.model_dump())

    @api.delete("/v1/garments/{key}", status_code=204)
    def delete_item(key: str, user: Owner) -> Response:
        if not library.remove_garment(db, user, key):
            raise HTTPException(404, "衣物不存在")
        return Response(status_code=204)

    @api.post("/v1/outfits", response_model_exclude_none=True)
    def outfits(payload: Request, user: Owner) -> Result:
        return plan(payload, user, planner)

    def plan(payload: Request, user: str, selected: Planner) -> Result:
        try:
            return recommend(payload, db.list_items(user), selected)
        except StaleInventory as exc:
            raise HTTPException(409, "衣橱有变化，请刷新后再试") from exc
        except InvalidPlan as exc:
            reasons = {
                "main_conflict": "推荐与已选主单品冲突。",
                "incomplete": "推荐缺少上装或下装。",
                "unknown_stock": "推荐引用了衣橱外的单品。",
                "duplicate_id": "推荐包含重复单品。",
                "duplicate_piece": "推荐包含重复品类。",
                "category": "推荐未遵守指定的单品品类。",
                "excluded": "推荐包含已排除的单品。",
                "intent": "模型未按本次对话要求回答。",
            }
            detail = reasons.get(str(exc), "模型没有返回格式正确的搭配清单。")
            if isinstance(selected, DeepSeekPlanner):
                detail += "已保留原选择，可改用免费规则或重新描述需求。"
            raise HTTPException(502, detail) from exc
        except ValueError as exc:
            raise HTTPException(422, "主单品与搭配条件冲突") from exc

    return api


app = create_app(
    database_target(),
    redis_url=redis_target(),
    providers=Providers.environment(),
    mock_sms=os.environ.get("OOTD_ENV") == "development" and os.environ.get("OOTD_MOCK_SMS") == "1",
    import_phone=os.environ.get("OOTD_IMPORT_PHONE"),
)
