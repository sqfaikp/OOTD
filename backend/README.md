# OOTD · FastAPI 服务

为 [移动端](../mobile/README.md) 提供访客衣橱和两种搭配推荐。Python 3.13、FastAPI、Pydantic、SQLite。常规启动只运行本地规则，即使环境中有模型密钥也不会发起计费请求。

## 在 Windows 上启动

**带试穿的本机入口**用于已安装下述依赖且配置好 `ARK_API_KEY` 的电脑。双击 [启动 OOTD AI.cmd](../启动%20OOTD%20AI.cmd)，或在 backend 目录执行 `.venv\Scripts\python.exe launch_ai.py`。程序在该进程内启用 AI，遵守显式的 `OOTD_ENABLE_AI=0`。启动时从 Expo 构建环境移除两项服务商密钥，在 [127.0.0.1:8189](http://127.0.0.1:8189) 同源提供页面和接口。浏览器只在用户确认各项操作后调用相应的模型接口。重复启动复用正在运行的服务。修改代码或配置后，请先按 Ctrl+C 停止旧服务再启动。此入口仅供电脑本机使用。

**免费规则和独立开发服务**可按下方流程启动。

本机依赖已经装在 backend/.venv 中。首次在其他电脑运行时，在 backend 目录执行 `py -3.13 -m venv .venv` 和 `.\.venv\Scripts\python.exe -m pip install -r requirements.txt`。

先在一个 PowerShell 窗口启动服务。

```powershell
Set-Location D:\OOTD\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

打开 [健康检查](http://127.0.0.1:8000/health) 或 [Swagger 接口文档](http://127.0.0.1:8000/docs)。再开一个 PowerShell 窗口启动 Expo Web。

```powershell
Set-Location D:\OOTD\mobile
$env:EXPO_PUBLIC_API_URL = 'http://127.0.0.1:8000'
npm run web
```

首页显示「后端模拟」即使用后端规则。点「衣橱」可以刷新、录入、改名、修改类别和移出。进入同一浏览器源和同一 API 地址可恢复访客会话。关闭两个进程用 Ctrl+C。回到离线模式时，清除当前窗口的环境变量并重启 Expo。

```powershell
Remove-Item Env:EXPO_PUBLIC_API_URL -ErrorAction SilentlyContinue
npm run web
```

真机的回环地址指向手机本身。真机连接需要设备可访问的受信任服务地址，建议 HTTPS。此版本允许自由创建访客，缺少生产账号、网关限流和账号恢复机制。请勿将开发服务直接暴露到公网。

## 可选的模型服务

默认关闭。仅在后端终端配置服务商环境变量，DeepSeek 使用 `DEEPSEEK_API_KEY`，火山方舟使用 `ARK_API_KEY`。可单独配置其中一个。密钥不要写入源码、Expo 公开变量或截图。需要真实调用时，在启动 Uvicorn 前执行 `$env:OOTD_ENABLE_AI = '1'`，再重启服务并重新打开客户端。设为 `0` 并重启服务即可关闭。免费规则始终可用。

- 识图、搭配决策、单套试穿分别确认。三个模型接口均要求访客凭证、`confirmed: true` 和独立的 `requestId`。确认后可能产生费用。上传前请裁掉个人信息。
- 本机不限制 DeepSeek 识图、搭配或 Seedream 试穿的每日次数。每次确认的新请求均可能产生费用。服务商的余额、权限与用量限制仍然有效。
- AI 版启动时对已配置的服务做 TLS 连接检查，不发送密钥、照片或生成请求。如果系统禁止联网，启动器会停止并提示在普通 Windows 环境运行。TLS 成功仅表示网络和证书可用，无法确认密钥权限、余额或模型输出。
- 服务端使用访客与请求编号防止重复提交。相同编号只发送一次，重复提交返回 429。确定未发送的连接失败会释放编号，发送后中断则保留编号，不自动重试。方舟的用量、权限或模型开通错误会单独提示。
- 照片和试穿图不写入 SQLite。调用记录只用于去重及计数。识图与试穿会将确认的图片经后端发给相应服务商，第三方的数据保留规则由其服务条款决定。

## API 与数据

| 路径 | 行为 |
| --- | --- |
| GET /health | 测试 SQLite 表可访问性 |
| POST /v1/sessions | JSON 传入 `{}` 新建空衣橱，传入 `{"includeSamples":true}` 复制 W01–W04 测试数据。返回随机访客 token |
| GET /v1/garments | 按最新入橱顺序读取自己的库存 |
| POST /v1/garments | 传入 id、name、category，只有此操作或显式初始化样品会增加库存 |
| GET、PUT、DELETE /v1/garments/{id} | 查看、修改名称与类别、移出。PUT 传 name 和 category。样品图片固定，仅可移出 |
| POST /v1/outfits | 返回 provider 和 looks。每套包含 title、reason、items 和 advice。灵感默认最多三套，衣橱按实际组合最多六套，缺少可用组合返回空数组 |
| GET /v1/capabilities | 返回 deepseek 和 seedream 开关，不返回密钥或剩余额度 |
| POST /v1/garments/identify | 发送单件 JPEG，返回名称、类别与细节，用户可更正 |
| POST /v1/ai/outfits | 传入 query，使用 DeepSeek 问答或搭配，衣橱模式按真实库存校验 |
| POST /v1/try-ons | 仅为所选一套生成一张 Seedream 试穿图，按清单接收可用参考图 |

除健康检查和创建访客外，以上业务接口都要求 `Authorization: Bearer <token>`。在 Swagger 先创建访客，再用 Authorize 填入 token。数据库只保存凭证摘要，衣物按访客和编号联合隔离。自定义编号以 item- 或 photo- 开头，类别为 top、outerwear、bottom、footwear。开发库默认位于 backend/data/ootd.sqlite3，可通过 OOTD_DB 更换。

使用带样品的访客，向 /v1/outfits 提交以下请求，预期只得到主单品和 W01。主单品不会入橱，未录入的鞋不会出现在清单。

```json
{
  "mode": "closet",
  "main": {"id": "knit", "category": "top", "name": "灰色亨利领针织衫"},
  "text": "周末看展，不要迷彩",
  "owned": [{"id": "W01"}, {"id": "W03"}]
}
```

- closet 省略 owned 时读取当前访客的全部库存，空数组表示没有候选。服务端只取请求中的编号，从 SQLite 重新获取属性。失效编号返回 409，含有越权或虚构单品的方案会被丢弃。
- free 可使用建议单品，不把建议标成库存。搭配决策只接收结构化资料与文字，不接收照片、本机 URI 或密钥。
- 原生客户端的访客凭证存放在 SecureStore，Web 使用浏览器存储。衣橱元数据会保留在服务端，清理本机数据不会删除服务端记录。没有跨设备登录。开发环境请使用测试资料。

## 多轮问答与数量

两种搭配接口的 `count` 可传 1 到 6 的整数。未传时识别本轮文字中的「一套」「2 套」等数量，忽略「第一套」等编号。明确数量时只向模型请求指定套数，所有候选校验、去重、评分后再按数量截取。免费灵感模式有四种模板，不补齐重复或虚构的方案。

DeepSeek 的 `query.intent` 默认是 `plan`，`ask` 只要文字回答，`auto` 可根据需求返回回答或搭配。文字答复包含 `reply` 和空的 `looks`，客户端保留原方案。客户端可传 `history`，最多六对 `user` 和 `assistant` 文本，另传 `current` 表示正在浏览的搭配。历史只作为参考，不会授予衣物访问权限。服务端不保存对话，继续对话仍需逐次确认付费请求。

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

1. 先按访客库存解析编号并执行排除条件。免费衣橱模式每扩展一个类别最多保留 48 个中间组合，控制大衣橱的计算量，不能保证穷举所有可能。未指定数量时，DeepSeek 在一次请求内给出三至五套灵感候选。
2. 后端把主单品原样放入每套搭配。DeepSeek 在灵感模式按品类填写其余单品的名称，衣橱模式只选择可用的库存编号。服务端逐套检查主单品、品类、排除条件和库存，保留合格方案，按无序单品编号集合去重。返回格式错误或非空候选全部无效时返回 502，不自动重试。诊断日志只记录错误类型和数量。命中明确场景的方案优先，同分保留原顺序。预置针织衫演示保留样片对照顺序。
3. 客户端通过 `advice.highlights` 和 `advice.tip` 展示最多三个要点及一条穿法。手动换款时隐藏原建议，恢复原版后显示。Seedream 每次依据当前单品重新计算穿法，结合本次确认的画像描述生成。年龄、身高与人物一致性都无法精确保证。

### 试穿画像

`POST /v1/try-ons` 可附带 `profile`。例如 `{"heightCm":169,"weightKg":68.5,"bodyType":"健壮","age":36}`。四个字段均可省略，额外字段会被拒绝。身高 80–250 厘米、体重 20–350 公斤，最多一位小数。年龄为 18–120 的整数。体型可选偏瘦、匀称、健壮、微胖、丰满、壮实。

服务端只把本次已填的值写入试穿提示词，不保存画像。未传或全空时延续原先约 25 岁、身高 175–180 厘米、身材匀称的成年男模特。画像保存在客户端，不随识图、对话或库存请求发送。

调整权重和指南后重启服务。新增特征时同步修改评分函数与[规则测试](tests/test_aesthetics.py)。测试覆盖同色叠穿去重、显眼图案、风格切换、库存不足、后录入单品入选、重复候选过滤与试穿提示。规则不依赖案例库或向量检索。

## 验证

在 Windows 上通过 54 项后端测试、31 项移动端单元测试、TypeScript 和 Ruff 检查。离线、FastAPI 免费规则和模拟模型三种模式均通过手机尺寸的 Chrome 交互回归，iOS 和 Android 已成功导出 Hermes 包。尚未在设备上测试系统安全存储、网络权限或相机。

[单次真实响应与检查结果](verification/deepseek-2026-12-18.json)记录了一次 deepseek-flash 请求。耗时 1.734 秒，输入 471、输出 213 tokens。两套均保留鼠尾草绿夹克和黑色防水防滑鞋。模型分别选择象牙白衬衫与炭灰九分西裤、深灰针织衫与海军蓝长裤，排除了大印花、短裤、麂皮鞋和跑鞋。此案例验证了本次约束遵守情况，不能推算总体准确率或图片还原度。

```powershell
Set-Location D:\OOTD\backend
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\python.exe verify_mobile.py
.\.venv\Scripts\python.exe verify_mobile.py --mock-ai
```

verify_mobile.py 需要 mobile 已安装 npm 依赖且本机可用 Chrome。它在临时目录建库，启动仅监听本机的 Uvicorn，导出 mobile/dist-api，再用浏览器跑完整交互。验证结束关闭服务，清理临时库，不接触正常使用的数据库。

两种联调请依次执行。带 `--mock-ai` 的脚本注入本地模拟响应，验证识图、更正、两种搭配模式、刷新续聊、收藏恢复、修改画像、试穿确认、版本隔离、联网切换和来源恢复。预期依次记录 identify、plan、render、ask、ask、render、plan、render、render、render、search。用新测试图核对主单品参考图与显示像素。取消上传、刷新与翻回已有结果不会增加调用。此流程不调用外部模型，无法验证真实识图准确率或试穿画质。

[独立模型验证](live_check.py) 只在手动传入 `--live` 时读取服务端 DEEPSEEK_API_KEY，每次执行最多发出一次 DeepSeek Flash 计费请求，无自动重试。它将 [DeepSeek 适配器](app/deepseek.py) 注入临时 FastAPI 实例，使用全新九件衣物和一个外部主单品，检查两套雨天穿搭。测试不读取用户衣橱，也不调用 Seedream。该脚本独立于上述服务开关。
