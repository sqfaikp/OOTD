# OOTD 后续工作与验收

**当前优先级是把开发环境安全迁到 Mac，再完成 iPhone 真机验证。** Windows 源环境保留到迁移验收完成。以下顺序用于安排工作，不代表迁移已经执行。

## 1. 准备完整代码

- [ ] 在源端运行 `git status -sb`、`git log -1 --oneline` 和 `git rev-parse HEAD`。保留未提交工作，检查版本库是否包含不应公开的内容。
- [ ] 用已同步的 Git 仓库或本地 Git bundle 传递 `develop`。公开发布前核对拟推送的全部提交。不要将账号会话、个人数据、密钥或备份加入版本库。
- [ ] 在 Mac 的新目录恢复仓库，切换到 `develop`，核对两端提交哈希一致，确认存在 `AGENTS.md`、`backend/`、`mobile/`、`docs/` 与 `prototype/`。若从 bundle 克隆，检查并将 origin 配置为同一个项目仓库，避免把文件路径当成 GitHub 地址。
- [ ] 在 Mac 的 Codex 中添加完整仓库根目录。移交聊天时核对目标电脑、项目和分支，移交后再次检查 Git 工作目录。聊天备份留在仓库之外。

仅有 iPhone 测试源码包时，可以跑独立真机预览，不能据此验收后端和 Git 历史迁移。

## 2. 在 Mac 上先验证代码

准备适配 Apple 芯片的 Node.js 24、Python 3.13、Docker Desktop、Chrome、Xcode 和 CocoaPods。在仓库根目录执行以下基础检查，使用项目自带的锁文件重新安装依赖。

```sh
cd mobile
npm ci
npm run typecheck
npm test
cd ../backend
python3.13 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m pytest -q
ruff check .
```

这些是 Mac 待执行的步骤。Windows 测试记录见[项目进度](PROJECT_STATUS.md)。不要跨系统复制 `.venv`、`node_modules` 或 Docker 数据目录。

## 3. 单独迁移用户数据

| 顺序 | 操作 | 验收 |
| --- | --- | --- |
| 源端同步 | 原浏览器及设备打开「我的 → 同步数据」，等候「已同步」。记录仍留在旧原型或尚未导入的数据 | 原设备上能确认要保留的账号、衣橱和搭配 |
| 一致备份 | 暂停源端写入。对当前 PostgreSQL 做逻辑备份，同时复制对应的 `backend/data/media`。备份放在私有位置 | 备份可读取，数据库导出与媒体来自同一时间段，记录表行数与媒体清单 |
| 目标准备 | 用 [后端说明](../backend/README.md) 的 `init_local.py` 和 Compose 启动独立的本机 PostgreSQL 与 Redis。恢复前检查目标库为空且未启动应用 | 不覆盖已有目标库或其他项目 |
| 还原和选择 | 用与备份格式匹配的 PostgreSQL 工具恢复表、序列和 Alembic 版本，复制媒体。确认本机连接配置后启用 `backend/data/postgres.enabled`，或使用明确的数据库与 Redis 环境变量 | 核对数据库类型、版本、主要表行数、图片文件及下一次新增记录。旧 SQLite 只作历史保留 |
| 重新配置 | 在目标系统单独配置需要的后端凭证。先用 `python launch_ai.py --rules` 验证登录和数据，再检查 AI 配置 | 原账号可登录、历史与收藏可查看、照片能打开。验证同步无需调用真实付费模型 |
| 切换 | 验收通过后再决定何时启用 Mac 作为主要写入端。发生异常时先暂停目标写入并核对差异 | 避免两套独立数据库同时写入后产生分叉 |

**迁移陷阱**　`backend/migrate.py` 用于旧 SQLite 到本机 PostgreSQL 的首次转换。已启用 PostgreSQL 的电脑迁到另一台电脑时需恢复当前 PostgreSQL 备份。不要用旧 SQLite 再次初始化已有数据的目标库。备份和恢复应在隔离目标上演练，不能仅凭「健康检查成功」判断数据完整。

## 4. iPhone 15 Pro 真机验收

- [ ] 按 [iPhone 测试指南](../mobile/IPHONE.md) 在 Mac 签名并安装。现有方案依赖独立的 Windows 临时入口，能在主库迁移前单独执行。
- [ ] 检查登录、键盘、灵动岛和底部安全区，验证相册与相机的允许、拒绝、取消及重新授权。
- [ ] 从文字或照片开始，试用「只给一套」「从衣橱搭配」、换款、撤销、收藏、全屏预览、重启恢复及断网重连。
- [ ] 若要只用 Mac 和手机，另行验证 Mac 上的隔离服务及网络权限。正式账号联调需独立解决可访问的安全接口和身份验证，保留现有模拟短信回环限制。

## 5. 后续候选事项

| 方向 | 完成标准 |
| --- | --- |
| Android 回归 | 模拟器或真机安装成功，在相同测试数据上复验登录、选图、搭配、同步与权限 |
| 服务上线准备 | 真实短信、环境隔离、HTTPS、限流和隐私说明完成验证。账号注销和跨账号访问有回归用例 |
| 云端与媒体 | 选定云资源后验证 OSS 私有图片访问、保留策略、备份还原及成本。采购和部署另行决定 |
| 衣橱与搭配体验 | 按真机反馈确定批量录入、标签与去重的优先级。评分改动先用固定样例对照 |
| 作品展示 | 更新架构、演示路径和测试证据，区分开发模拟、真实模型和实机结果。演示资料不含用户数据 |

案例采集、pgvector 与多模态 RAG 继续暂缓。
