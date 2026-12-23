# OOTD 系统架构

## 请求路径

```text
Expo Router   AI 搭配 / 衣橱 / 我的
    │
    ├─ auth.ts 设备会话       store.ts 当前状态与同步调度
    │                           ├─ archive.ts / libraryStorage* 设备缓存
    │                           └─ sync.ts 三方合并
    └─ service.ts HTTP 请求
           │
           ▼
FastAPI   accounts.py / main.py / library.py
    ├─ database.py → PostgreSQL       Redis 辅助限流
    ├─ library.py  → 私有图片目录
    ├─ styling.py  → 规则或 DeepSeek → 校验、去重、评分
    └─ providers.py → 已确认的识图与试穿请求
```

[移动端目录](../mobile/src/)与[后端目录](../backend/app/)分别存放下列模块。完整接口说明和参数边界见[后端 API 表](../backend/README.md#api-与数据)。

## 登录与库存

- [路由布局](../mobile/app/_layout.tsx)先恢复登录。未登录展示登录页，注销中仅可撤销或退出，离线展示只读页面。
- [auth.ts](../mobile/src/auth.ts)负责登录、续期、退出及账号切换。浏览器刷新凭证使用 HttpOnly Cookie，原生端使用 SecureStore。服务端 [accounts.py](../backend/app/accounts.py)校验访问凭证和设备会话，修改或重置密码会使旧设备凭证失效。
- `/v1/garments` 管理库存，`/v1/library` 管理账号存档。服务端以当前账号的 garments 表确定实际库存，存档中的历史快照不能凭空增加衣物。历史库存检查还要覆盖复刻与版本采用操作。

## 从单品到试穿

| 阶段 | 代码位置 | 数据流 |
| --- | --- | --- |
| 照片确认 | [photos.tsx](../mobile/src/photos.tsx)、[references.ts](../mobile/src/references.ts) | [识别授权与分类纠正](../mobile/src/Recognition.tsx)由单张和批量入口共用。授权只存本机 AsyncStorage，按后端和账号隔离。新选照片自动识别，失败后用户确认才重试。模型参考图单独转码，避免发送设备路径 |
| 需求和上下文 | [conversation.ts](../mobile/src/conversation.ts)、[service.ts](../mobile/src/service.ts) | 整理当前需求、主单品、模式、数量、近期对话和联网选择 |
| 规则与 AI | [main.py](../backend/app/main.py)、[styling.py](../backend/app/styling.py)、[deepseek.py](../backend/app/deepseek.py) | 免费规则走 `/v1/outfits`，DeepSeek 走 `/v1/ai/outfits`。衣橱模式先解析账号库存编号。文字答复可以不含新清单 |
| 排序与解释 | [aesthetics.py](../backend/app/aesthetics.py)、[web_search.py](../backend/app/web_search.py) | 后端核验方案，按单品集合去重，按场景及评分排序。联网来源和查询时间随对话保留 |
| 编辑与复刻 | [domain.ts](../mobile/src/domain.ts)、[Editor.tsx](../mobile/src/Editor.tsx)、[Recreate.tsx](../mobile/src/Recreate.tsx) | 变更先生成预览，采用前复核。复刻从已有清单匹配在库衣物，未匹配的建议不自动入库 |
| 试穿 | [Results.tsx](../mobile/src/Results.tsx)、[providers.py](../backend/app/providers.py) | 确认清单、参考图和画像后调用 `/v1/try-ons`。结果关联当前版本，切换或预览不会自动重发 |

服务端按账号和请求编号登记模型调用。明确未发出的请求可释放编号，发送后中断的请求仍保留编号。排查失败时先区分网络、库存冲突、模型返回校验和供应商用量，避免重复扣费。

## 同步、冲突与清理

1. [store.ts](../mobile/src/store.ts)按服务地址与账号选择设备存档。[archive.ts](../mobile/src/archive.ts)将媒体从 JSON 中拆出，相同图片在本次存档内复用编号。Web 使用 IndexedDB，原生端使用 AsyncStorage 索引和应用文档目录。
2. 登录、保存后、切回前台、前台定时检查或手动刷新触发同步。[sync.ts](../mobile/src/sync.ts)比较上次同步基线、本机记录和服务端快照。独立修改合并，同条记录冲突时优先本机未同步编辑，已删除记录优先移除。
3. 新图片先上传至 `/v1/library/media/{key}`。提交存档时携带 revision，过期版本返回 409 后重新合并。服务端校验图片引用与账号归属。设备按需下载本地缺少的媒体。
4. [library.py](../backend/app/library.py)负责 JPEG 转码、存档、回收站、恢复与到期清理。PostgreSQL 环境的媒体位于 `backend/data/media`。服务启动及运行期间每 5 分钟检查过期数据。保留规则见[决策记录](DECISIONS.md)。

## 运行与存储边界

- [config.py](../backend/app/config.py)按 `OOTD_DATABASE_URL`、`OOTD_DB`、`data/postgres.enabled` 的顺序选择数据库。无配置和激活文件时使用兼容 SQLite。排查「数据消失」先检查实际数据库、账号与客户端服务地址。
- [compose.yaml](../backend/compose.yaml)在本机回环地址提供 PostgreSQL 17（55439）和 Redis 7（56389）。PostgreSQL 使用命名卷。Redis 限流数据可以重新建立。
- [database.py](../backend/app/database.py)启动时通过 [Alembic 修订](../backend/db_migrations/versions/)初始化 PostgreSQL。首版表覆盖账号、设备、库存和调用记录，第二版增加 libraries、media、recycle 和 closures。
- [launch_ai.py](../backend/launch_ai.py)在 8189 同源提供 Expo Web 和 FastAPI。[offline.js](../backend/offline.js)仅缓存公开应用资源。分开调试时客户端通过 `EXPO_PUBLIC_API_URL` 指定后端。
- [iphone_preview.py](../backend/iphone_preview.py)只为指定局域网手机提供隔离测试服务。使用新建的临时 SQLite 和测试账号，停用真实模型与短信，不继承原 PostgreSQL 数据。
