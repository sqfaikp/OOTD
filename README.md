# OOTD

围绕一件衣物生成穿搭，或只从已录入的衣橱中选择搭配。也可以从喜欢的方案出发，[用自己的衣橱复刻](mobile/README.md#用我的衣橱复刻)。支持多轮问答、单品替换、虚拟模特试穿、购物对比和衣橱缺口分析。

对话、收藏和试穿图可在本机恢复。在「我的 → 我的画像」选填身高、体重、体型和年龄，确认试穿后按这些信息生成虚拟模特。

| AI 搭配 | 购物对比 | 衣橱缺口 |
| --- | --- | --- |
| ![穿搭清单](mobile/screenshots/match.png) | ![购物对比](mobile/screenshots/purchase.png) | ![衣橱缺口](mobile/screenshots/gaps.png) |

## 快速开始

先安装 Node.js 24 和 Python 3.13。在项目根目录用 PowerShell 启动本机免费规则版，无需模型或短信密钥。

```powershell
cd mobile
npm ci
cd ../backend
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe launch_ai.py --rules
```

打开 [本机预览](http://127.0.0.1:8189)，从[登录页](mobile/screenshots/login.png)选择「注册新账号」。使用测试号码和独立密码，模拟验证码显示在页面上，无法证明真实手机号归属。所有业务页面都要求登录。已配置 AI 的电脑可以继续用「启动 OOTD AI.cmd」。两个入口共用端口，请先停止已运行的服务再切换。

支持账号注册、密码或验证码登录、找回密码、多设备登录和[账号设置](mobile/screenshots/account.png)。账号资料及衣橱清单存于后端，衣物照片、画像、收藏、历史和试穿图仍按账号存于设备。[账号与旧数据导入说明](backend/README.md#手机号账号)。

## 工程目录

- [mobile](mobile/README.md) 包含 React Native、Expo Router、TypeScript 和 Zustand 客户端。iOS、Android 已通过 Expo 导出，仍需真机验证。
- [backend](backend/README.md) 提供 Python、FastAPI 和 SQLite 服务，包含衣橱管理、搭配评分和模型接口。DeepSeek 和 Seedream 按需启用，密钥只在服务端配置，真实调用可能计费。
- [docs](docs/README.md) 包含产品需求、设计方案和早期验证记录。当前实现以移动端和后端说明为准。
- [prototype](prototype/) 保留早期网页原型。在 Windows 项目根目录运行 `powershell -File .\prototype\build.ps1` 可生成独立网页 `OOTD.html`。

## 验证

在 `mobile` 目录运行 `npm run typecheck` 和 `npm test`。安装后端依赖后，在 `backend` 目录运行 `python -m pytest -q`。安装 Chrome 后可用 `python verify_mobile.py --mock-ai` 在临时数据库上验证移动端和模拟模型的交互。

数据库、个人试穿输出、密钥和本地构建产物不纳入版本管理。仓库中的衣物样品和界面截图用于开发和验证。
