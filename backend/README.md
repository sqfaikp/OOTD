# OOTD · FastAPI 服务

为 [移动端](../mobile/README.md) 提供手机号账号、个人衣橱和两种搭配推荐。Python 3.13、FastAPI、Pydantic、SQLAlchemy、Alembic、PostgreSQL 和 Redis。常规启动只运行本地规则，即使环境中有模型密钥也不会发起计费请求。

## 数据库选型

正式环境的主数据库选用 **PostgreSQL**，不引入 MySQL。后续建设穿搭案例库时，在同一数据库启用 **pgvector**，用于存储和检索单品及整套穿搭的特征向量。案例采集与多模态 RAG 仍暂缓。

本机用 Docker Desktop 运行 PostgreSQL 17 和 Redis 7。只监听回环地址，端口分别为 55439 和 56389。Redis 用于短信请求限流，失联时仍通过数据库限流。尚未部署公网服务或接入 OSS。

首次安装 Python 依赖后，在 backend 目录执行下列命令。迁移旧库前先停止旧服务，避免复制过程中仍有写入。

```powershell
.\.venv\Scripts\python.exe init_local.py
docker compose --env-file data/.env up -d --wait
if (Test-Path data/ootd.sqlite3) { .\.venv\Scripts\python.exe migrate.py }
.\.venv\Scripts\python.exe migrate.py --activate
```

- 初始化只在首次生成 data/.env。数据库使用 Docker 命名卷。请备份凭证、数据库与 data/media，不要删除卷。干跑用临时 schema 逐表比对旧库，完成后删除这个临时 schema。激活时仅向空库导入并校验，成功后写入 data/postgres.enabled。原 SQLite 文件保留，之后不会双写。已启用媒体存储的 SQLite 需单独迁移图片，脚本会拒绝直接复制。
- 已激活的本机启动器会在 PostgreSQL 未运行时尝试启动 Docker 和本项目容器。独立运行 Uvicorn 前请先启动容器。设置 OOTD_DATABASE_URL（postgresql+psycopg 格式）和 OOTD_REDIS_URL 可改用指定实例。没有连接配置和激活标记时保留 SQLite 兼容模式，供旧环境和隔离测试使用。已激活后不会在故障时切回旧库。

## 账号同步和数据保留

- 数据按登录账号隔离。服务端保存库存、昵称和头像、四项画像、偏好、缺口确认、最近 50 条对话、收藏以及每套原版与最近 5 个修改版本。快照使用版本号防止并发覆盖，冲突返回 409，由客户端重新合并。库存以 garments 表为准，快照不能增加衣物。
- 图片经服务端校正方向、压缩为 JPEG 后按账号保存在 data/media，库存及对话照片长边最多 1440 像素，试穿图最多 2560 像素。数据库保存图片编号与首传时间。普通试穿图保留 30 天，收藏中的对应搭配受保护，取消收藏后恢复按首传时间计算。清理图片不删除穿搭清单。
- 移出衣物、清除历史、取消收藏后可以在 7 天内从回收站恢复。历史搭配引用的单品图继续保留。过期清理在启动时及运行期间每 5 分钟执行一次。失去所有引用的图片在上传满 1 小时后清理。
- 申请注销需要当前密码，7 天内可登录撤销。冷静期内暂停业务访问，到期后清理服务端账号及关联资料。旧 SQLite 备份、设备离线缓存和第三方服务持有的数据不会随之远程擦除。

## 在 Windows 上启动

**带试穿的本机入口**用于已安装下述依赖且配置好 `ARK_API_KEY` 的电脑。双击 [启动 OOTD AI.cmd](../启动%20OOTD%20AI.cmd)，或在 backend 目录执行 `.venv\Scripts\python.exe launch_ai.py`。程序在该进程内启用 AI，遵守显式的 `OOTD_ENABLE_AI=0`。启动时从 Expo 构建环境移除两项服务商密钥，在 [127.0.0.1:8189](http://127.0.0.1:8189) 同源提供页面和接口。浏览器只在用户确认各项操作后调用相应的模型接口。重复启动复用正在运行的服务。修改代码或配置后，请先按 Ctrl+C 停止旧服务再启动。此入口仅供电脑本机使用。

**免费规则和独立开发服务**可按下方流程启动。

本机依赖已经装在 backend/.venv 中。首次在其他电脑运行时，在 backend 目录执行 `py -3.13 -m venv .venv` 和 `.\.venv\Scripts\python.exe -m pip install -r requirements.txt`。

也可使用 `launch_ai.py --rules` 在 8189 端口一键启动免费规则版和模拟短信。分开调试时，先在一个 PowerShell 窗口启动后端。

```powershell
Set-Location D:\OOTD\backend
$env:OOTD_ENV = 'development'
$env:OOTD_MOCK_SMS = '1'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-proxy-headers
```

打开 [健康检查](http://127.0.0.1:8000/health) 或 [Swagger 接口文档](http://127.0.0.1:8000/docs)。再开一个 PowerShell 窗口启动 Expo Web。

```powershell
Set-Location D:\OOTD\mobile
$env:EXPO_PUBLIC_API_URL = 'http://127.0.0.1:8000'
npm run web
```

浏览器请使用 127.0.0.1 打开 Expo 页面，确保页面和 API 使用相同的主机名，避免跨站 Cookie 失效。关闭两个进程用 Ctrl+C。

## iPhone 临时测试服务

在可信家庭网络中运行 `.\.venv\Scripts\python.exe iphone_preview.py` 并填写 iPhone 的内网 IPv4 地址。程序只绑定通往该手机的本机内网接口和 8190 端口，只接受该来源 IP 的原生客户端 API 请求，不信任代理转发头。测试密码每次启动随机生成，服务只使用独立临时库、测试衣物和免费规则。正常停止会清理服务端临时目录。此入口使用明文 HTTP，请勿使用真实密码、个人照片或公网转发。[Mac 安装和联调](../mobile/IPHONE.md)

## 手机号账号

- 本机启动器仅监听 127.0.0.1，默认开发模式。独立的 app.main 需同时设置上述两个变量才启用模拟短信。生产环境设 `OOTD_ENV=production`，不会返回测试验证码，也不能使用开发账号或旧访客凭证。真实短信供应商尚未接入。不要将开发服务开放到公网或设置反向代理。模拟短信会把验证码返回客户端，任何能访问开发服务的人都可模拟登录，请只用测试数据。
- 仅支持中国大陆手机号。点「注册新账号」或「验证码登录」获取 6 位验证码，同一号码 60 秒一次、24 小时最多 10 次。验证码有效期 5 分钟，最多尝试 5 次。新号码验证后必须在 5 分钟内设置 9–15 位英文字母与数字组合密码才建号。密码使用 Argon2id 哈希。注册时可选加入四件示例衣物，默认空衣橱。
- 访问凭证有效期 15 分钟。每个设备的刷新凭证独立，有效期为上次刷新后 90 天。浏览器使用 HttpOnly、SameSite=Strict Cookie，原生端使用 SecureStore。退出仅撤销当前设备。修改或找回密码会撤销所有旧会话并为操作设备签发新凭证，其他设备下次校验时需重新登录。
- 旧数据不会自动归给首个注册账号。需要迁移时，在启动前用 PowerShell 设置 `$env:OOTD_IMPORT_PHONE = Read-Host '目标账号手机号'`，再启动同一 API 地址和数据库。用原浏览器登录指定账号，从「我的 → 账号设置 → 导入旧版数据」确认。后端核对原访客凭证后复制原衣橱，客户端复制对应的本机存档，已有同编号项目优先，保留旧记录。完成后移除该变量再重启。仅支持原先连过该后端且保有访客凭证的存档，纯离线版的独立存档保留原位。

## 可选的模型服务

默认关闭。仅在后端终端配置服务商环境变量，DeepSeek 使用 `DEEPSEEK_API_KEY`，火山方舟使用 `ARK_API_KEY`。可单独配置其中一个。密钥不要写入源码、Expo 公开变量或截图。需要真实调用时，在启动 Uvicorn 前执行 `$env:OOTD_ENABLE_AI = '1'`，再重启服务并重新打开客户端。设为 `0` 并重启服务即可关闭。免费规则始终可用。

- 识图、搭配决策、单套试穿分别确认。三个模型接口均要求账号访问凭证、`confirmed: true` 和独立的 `requestId`。确认后可能产生费用。上传前请裁掉个人信息。
- 本机不限制 DeepSeek 识图、搭配或 Seedream 试穿的每日次数。每次确认的新请求均可能产生费用。服务商的余额、权限与用量限制仍然有效。
- AI 版启动时对已配置的服务做 TLS 连接检查，不发送密钥、照片或生成请求。如果系统禁止联网，启动器会停止并提示在普通 Windows 环境运行。TLS 成功仅表示网络和证书可用，无法确认密钥权限、余额或模型输出。
- 服务端使用账号与请求编号防止重复提交。相同编号只发送一次，重复提交返回 429。确定未发送的连接失败会释放编号，发送后中断则保留编号，不自动重试。方舟的用量、权限或模型开通错误会单独提示。
- 同步照片保存在后端的私有文件目录中。调用记录只用于去重及计数。识图与试穿会将确认的图片经后端发给相应服务商，第三方的数据保留规则由其服务条款决定。

## API 与数据

| 路径 | 行为 |
| --- | --- |
| GET /health | 测试当前数据库可访问性 |
| POST /v1/auth/code、verify | 发送及核验登录或重置验证码。新用户、重置密码流程返回短期票据 |
| POST /v1/auth/complete、login | 票据注册或重置密码、密码登录 |
| POST /v1/auth/refresh、logout | 续期、撤销当前设备 |
| POST /v1/auth/password、import | 修改密码、导入指定账号的旧数据 |
| PUT /v1/auth/account | 修改昵称及头像 |
| POST /v1/auth/close、cancel-close | 申请注销、撤销注销 |
| GET、PUT /v1/library | 读取、按 revision 更新账号快照，返回回收站摘要 |
| GET、PUT /v1/library/media/{key} | 下载、上传当前账号的图片 |
| POST /v1/library/restore/{key} | 恢复回收站记录 |
| GET /v1/garments | 按最新入橱顺序读取自己的库存 |
| POST /v1/garments | 传入 id、name、category，也可通过导入、恢复或显式初始化样品增加库存 |
| GET、PUT、DELETE /v1/garments/{id} | 查看、修改名称与类别、移出。PUT 传 name 和 category。样品图片固定，仅可移出 |
| POST /v1/outfits | 返回 provider 和 looks。每套包含 title、reason、items 和 advice。灵感默认最多三套，衣橱按实际组合最多六套，缺少可用组合返回空数组 |
| GET /v1/capabilities | 返回 deepseek 和 seedream 开关，不返回密钥或剩余额度 |
| POST /v1/garments/identify | 发送单件 JPEG，返回名称、类别与细节，用户可更正 |
| POST /v1/ai/outfits | 传入 query，使用 DeepSeek 问答或搭配，衣橱模式按真实库存校验 |
| POST /v1/try-ons | 仅为所选一套生成一张 Seedream 试穿图，按清单接收可用参考图 |

衣橱、搭配、试穿及修改账号等接口要求 `Authorization: Bearer <access>`。刷新和登出使用设备凭证。数据库只保存令牌摘要，衣物按账号和编号隔离。自定义编号以 item- 或 photo- 开头，类别为 top、outerwear、bottom、footwear。开发库默认位于 backend/data/ootd.sqlite3，可通过 OOTD_DB 更换。

使用带样品的账号，向 /v1/outfits 提交以下请求，预期只得到主单品和 W01。主单品不会入橱，未录入的鞋不会出现在清单。

```json
{
  "mode": "closet",
  "main": {"id": "knit", "category": "top", "name": "灰色亨利领针织衫"},
  "text": "周末看展，不要迷彩",
  "owned": [{"id": "W01"}, {"id": "W03"}]
}
```

- closet 省略 owned 时读取当前账号的全部库存，空数组表示没有候选。服务端只取请求中的编号，从当前账号库存重新获取属性。失效编号返回 409，含有越权或虚构单品的方案会被丢弃。
- free 可使用建议单品，不把建议标成库存。搭配决策只接收结构化资料与文字，不接收照片、本机 URI 或密钥。
- 同一后端可跨设备登录并读取昵称、头像与衣橱清单。衣物照片、画像、收藏、历史及试穿图仍保存在设备上。

## 多轮问答与数量

两种搭配接口共用[品类限制](app/category_limits.py)。先解析本轮的明确指令，再按账号库存过滤候选，最后逐套校验。指定上衣后说「只配裤子」，每套只能有主单品和一件下装。「不要外套和鞋子」排除两个品类。「只换裤子」属于编辑意图，「不要皮鞋」只排除特定款式，两者均不触发整类限制。规则只处理已支持的中文句式，款式等细节由模型理解。

主单品与排除条件冲突时返回 422。受限品类无法满足上下装最低要求，或衣橱缺少指定品类时，服务端直接返回空清单，不调用模型。模型返回的额外或缺失品类会使该套候选失效，不通过删除单品来保留与清单不符的理由。

两种搭配接口的 `count` 可传 1 到 6 的整数。未传时识别本轮文字中的「一套」「2 套」等数量，忽略「第一套」等编号。明确数量时只向模型请求指定套数，所有候选校验、去重、评分后再按数量截取。免费灵感模式有四种模板，不补齐重复或虚构的方案。

DeepSeek 的 `query.intent` 默认是 `plan`，`ask` 只要文字回答，`auto` 可根据需求返回回答或搭配。文字答复包含 `reply` 和空的 `looks`，客户端保留原方案。客户端可传 `history`，最多六对 `user` 和 `assistant` 文本，另传 `current` 表示正在浏览的搭配。历史只作为参考，不会授予衣物访问权限。对话通过账号存档接口单独同步，继续对话仍需逐次确认付费请求。

## 联网搜索

在 `POST /v1/ai/outfits` 传入 `query.webSearch: true` 启用当轮 [DeepSeek 联网工具](https://api-docs.deepseek.com/zh-cn/guides/web_tools/)。客户端会按天气、实时信息等关键词预选开关。API 字段默认为关闭，兼容旧客户端。搜索请求提供服务器本地日期和时区，使用 `deepseek_web_search`，沿用同一次模型请求。该工具与强制 JSON 输出不兼容，联网时以提示词约束输出并执行原有结构、主单品和库存校验。

只有服务商返回完成的检索及可用的 HTTPS 来源时才附带 `web.checkedAt` 和 `web.sources`。优先展示引用链接，最多三个站点，不传回搜索摘要、签名和推理内容。未取得来源时返回明确错误，不自动重试。来源只表明执行过搜索，天气预报仍需核对日期和地点。

## 男装搭配规则

[规则库](app/style_rules.json)记录原编号、权重和给 DeepSeek 的指南。[评分逻辑](app/aesthetics.py)依据衣物名称、主单品的可见细节和用户需求判断。各维度至多计算一次，符合加分，冲突减分，信息不足或没有适用条件时记零分。数值是首版产品偏好，尚未用用户反馈校准。

| 原编号 | 合并后的维度 | 权重 | 判定示例 |
| --- | --- | ---: | --- |
| 01、02、03 | 配色 | 3 | 主色过多降序。同色深浅和颜色呼应同时出现也只加一次。明确要求撞色时放宽 |
| 04、05 | 廓形比例 | 4 | 短上装配高腰、宽腿或直筒下装。合身上装也能平衡宽裤 |
| 06 | 裤鞋衔接 | 4 | 工装裤搭厚底鞋靴，极简风可选薄底鞋做反差。缺鞋跳过 |
| 07 | 视觉重点 | 5 | 迷彩搭素色上装更靠前。明确要求混搭印花时放宽 |
| 08 | 材质层次 | 2 | 衣服名称中可识别针织与牛仔等质感差异时加分 |
| 09 | 风格协调 | 3 | 鼓励风格统一或用户指定的两种风格混搭，避免仅因一对裤鞋协调重复奖励 |
| 10 | 穿法细节 | 0 | 按当前版本的单品给出外套开合、腰线、袖口、领口和裤脚建议，传入试穿提示词 |

1. 先按账号库存解析编号并执行排除条件。免费衣橱模式每扩展一个类别最多保留 48 个中间组合，控制大衣橱的计算量，不能保证穷举所有可能。未指定数量时，DeepSeek 在一次请求内给出三至五套灵感候选。
2. 后端把主单品原样放入每套搭配。DeepSeek 在灵感模式按品类填写其余单品的名称，衣橱模式只选择可用的库存编号。服务端逐套检查主单品、品类、排除条件和库存，保留合格方案，按无序单品编号集合去重。返回格式错误或非空候选全部无效时返回 502，不自动重试。诊断日志只记录错误类型和数量。命中明确场景的方案优先，同分保留原顺序。预置针织衫演示保留样片对照顺序。
3. 客户端通过 `advice.highlights` 和 `advice.tip` 展示最多三个要点及一条穿法。手动换款时隐藏原建议，恢复原版后显示。Seedream 每次依据当前单品重新计算穿法，结合本次确认的画像描述生成。年龄、身高与人物一致性都无法精确保证。

### 试穿画像

`POST /v1/try-ons` 可附带 `profile`。例如 `{"heightCm":169,"weightKg":68.5,"bodyType":"健壮","age":36}`。四个字段均可省略，额外字段会被拒绝。身高 80–250 厘米、体重 20–350 公斤，最多一位小数。年龄为 18–120 的整数。体型可选偏瘦、匀称、健壮、微胖、丰满、壮实。

试穿接口只把本次已填的值写入提示词。未传或全空时延续原先约 25 岁、身高 175–180 厘米、身材匀称的成年男模特。画像随账号存档单独同步，不随识图、搭配决策或库存请求发送。

调整权重和指南后重启服务。新增特征时同步修改评分函数与[规则测试](tests/test_aesthetics.py)。测试覆盖同色叠穿去重、显眼图案、风格切换、库存不足、后录入单品入选、重复候选过滤与试穿提示。规则不依赖案例库或向量检索。

## 验证

在 Windows 上通过 68 项后端测试、42 项移动端单元测试、TypeScript 和 Ruff 检查。FastAPI 免费规则和模拟模型两种模式均通过手机尺寸的 Chrome 交互回归，iOS 和 Android 已成功导出 Hermes 包。尚未在设备上测试系统安全存储、网络权限或相机。

[单次真实响应与检查结果](verification/deepseek-2026-12-18.json)记录了一次 deepseek-flash 请求。耗时 1.734 秒，输入 471、输出 213 tokens。两套均保留鼠尾草绿夹克和黑色防水防滑鞋。模型分别选择象牙白衬衫与炭灰九分西裤、深灰针织衫与海军蓝长裤，排除了大印花、短裤、麂皮鞋和跑鞋。此案例验证了本次约束遵守情况，不能推算总体准确率或图片还原度。

```powershell
Set-Location D:\OOTD\backend
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\python.exe verify_mobile.py
.\.venv\Scripts\python.exe verify_mobile.py --mock-ai
```

要在本机 PostgreSQL 的临时 schema 中复测，在两条 verify_mobile.py 命令中分别加上 `--postgres`。也可设置 `$env:TEST_POSTGRES='1'` 后执行 `.\.venv\Scripts\python.exe -m pytest -q tests/test_library.py`，覆盖账号隔离、冲突、图片过期、库存、恢复及注销。

verify_mobile.py 需要 mobile 已安装 npm 依赖且本机可用 Chrome。它在临时目录建库，启动仅监听本机的 Uvicorn，导出 mobile/dist-api，再用浏览器跑完整交互。验证结束关闭服务，清理临时库，不接触正常使用的数据库。

两种联调请依次执行。带 `--mock-ai` 的脚本注入本地模拟响应，验证识图、更正、两种搭配模式、刷新续聊、收藏恢复、修改画像、试穿确认、版本隔离、联网切换和来源恢复。预期依次记录 identify、plan、render、ask、ask、render、plan、render、render、render、search。用新测试图核对主单品参考图与显示像素。取消上传、刷新与翻回已有结果不会增加调用。此流程不调用外部模型，无法验证真实识图准确率或试穿画质。

[独立模型验证](live_check.py) 只在手动传入 `--live` 时读取服务端 DEEPSEEK_API_KEY，每次执行最多发出一次 DeepSeek Flash 计费请求，无自动重试。它将 [DeepSeek 适配器](app/deepseek.py) 注入临时 FastAPI 实例，使用全新九件衣物和一个外部主单品，检查两套雨天穿搭。测试不读取用户衣橱，也不调用 Seedream。该脚本独立于上述服务开关。
