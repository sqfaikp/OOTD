# OOTD 产品文档

## 移动端项目交接

在 OOTD 仓库根目录打开新对话或 Agent，确保它能读取当前工作区。首次在另一台设备接手时，确认所选分支包含 [CORE.md](memory/CORE.md) 和 [ACTIVE_CONTEXT.md](memory/ACTIVE_CONTEXT.md)。

**先检查，等待确认**

> 继续 OOTD 项目。请先读 AGENTS.md、docs/memory/CORE.md 和 docs/memory/ACTIVE_CONTEXT.md，核对 Git 分支、最新提交和未提交改动。按需通过 docs/memory/INDEX.md 查阅业务文档。用中文概括当前进度、阻塞和下一步计划，先不要修改文件。

**直接开发指定功能**

> 继续 OOTD 项目。请先读 AGENTS.md、docs/memory/CORE.md 和 docs/memory/ACTIVE_CONTEXT.md，核对 Git 状态。按 docs/memory/INDEX.md 选读相关业务文档，完成【填写本次任务】并验证。按需更新两层记忆，不记录聊天历史。

当前移动端请看[启动说明](../mobile/README.md)。下文的 5178 端口和离线 HTML 用于早期网页原型。

## 体验 DeepSeek 和 Seedream 版

双击项目根目录的 [启动 OOTD.cmd](../启动%20OOTD.cmd)，浏览器会打开 [本机体验版](http://127.0.0.1:5178/)。看见顶部的「DeepSeek」就可以开始。已启动时再次双击会打开现有服务。自行启动的服务可在对应终端按 Ctrl+C 停止。直接打开 [OOTD.html](../OOTD.html) 会进入离线版。两个入口的浏览器存储相互独立。

- 试试输入「周末去看展，想穿得轻松一点」，也可先选灰色针织衫，再点击「生成穿搭」。输入「第二套只换成黑色匡威帆布鞋」可以检查修改草稿，确认后生成新效果。
- 从衣橱搭配时，除指定主单品外，原型只接受衣橱清单中的单品。可用「不要迷彩」检查筛选。现阶段最多提交 96 件衣橱单品的名称、类别、编号及衣物细节摘要。
- 在「我的 → 穿搭偏好」中可填写喜欢或想避开的穿法。「从穿搭图提取偏好」会先预览参考图，确认后才调用 DeepSeek，单独按量计费。可编辑或清空提取的文字，保存后用于后续在线推荐。参考照不会作为单品入橱，也不发给生图服务。
- 「参考我的收藏」默认关闭。开启后，从所收藏的版本中提取至少两套穿搭共有的风格和单品标签，最多发送五个。取消收藏会影响下次计算。已保存的历史推荐仍保留当时的依据。
- 在新生成的在线搭配下点击「推荐依据」，查看当时提供给模型的偏好、原则与案例。案例按品类和特征词选取，每次最多两条。初版包含三条项目试穿记录和七条原创文字示例。案例是参考信息，不保证模型逐条采用。已修改的版本不显示原推荐依据。
- 服务启动后运行 `node prototype/taste-test.cjs` 可用两份本地识别记录和模拟接口验证上述流程，无需调用计费模型。测试需要 Playwright、Chrome 和 `output/seedream/auto-pair-01` 中的记录。
- 照片默认留在本机。点击「用 DeepSeek 识别」会发送当前预览图，请先裁掉无关信息。名称和类别可以手动更正。文字对话和搭配请求会发送最近的对话、风格偏好、单品信息和当前搭配。接口按量计费，点击顶部「DeepSeek」可查看最近一次耗时和用量。
- 「生成穿搭」最多推荐三套，先展示本地预览。「近似款预览」只近似展示颜色和轮廓。购买判断和衣橱缺口仍在本机处理。
- 在上身图上点「AI 试穿」，选择只生成当前一套或生成尚未出图的搭配。每张约 0.12 元，三张约 0.36 元，另计对话费用。批量请求逐张执行，遇到错误立即停止。已生成的图片在翻页和刷新时不会重新收费。
- 点「修改穿搭」换好单品，再点「生成新效果」。可选 Seedream 只修改当前一套，或仅使用本地预览。此前有 AI 上身图时会以它为参考，左右切换版本并点「采用此版本」确认。
- 付费试穿需要服务端读取用户环境变量 `ARK_API_KEY`。确认后才把所选单品照片、描述、体型偏好和修改时的原上身图发送给火山方舟。生成图保存在本机 `output/seedream/renders`，历史记录只存图片编号。清理浏览器数据不会删除这个文件夹中的图片。
- 若出现用量上限提示，请在[方舟开通管理](https://ark.volcengine.com/region%3Acn-beijing/openManagement)检查 Seedream 5.0 Flash 的用量设置。生图单价以[方舟官方定价](https://console.volcengine.com/ark/region%3Acn-beijing/docs/model-pricing)为准。运行服务后可用 `node prototype/seedream-test.cjs` 检查模拟生图流程，不调用计费服务。

服务使用本机 Node.js 24 和系统变量 `DEEPSEEK_API_KEY`，仅监听回环地址。修改前端后运行 `./prototype/build.ps1` 后刷新浏览器。修改后端代码需要重启服务。`node prototype/smoke.cjs` 为离线检查。`node prototype/live-test.cjs --live --styles --closet --image` 会发起计费请求，测试需要 Playwright 与 Chrome。模型和价格以 [DeepSeek 官方文档](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) 为准。

## 设计记录

已确定视觉方案 A（黑白极简），沿用交互方案 C（快捷操作与对话融合）。底部导航为「AI 搭配」「衣橱」「我的」。可在浏览器中打开[本地交互原型](../OOTD.html)，体验新版首页、同页对话和衣橱搭配修改。下方静态图保留早期设计作参考。

| 想弄清的问题 | 读哪份文档 |
| --- | --- |
| 用户遇到了什么困难？哪些选择已确认？ | [产品定位与访谈记录](01-product-decisions.md) |
| 用户怎么操作？做到什么程度算完成？ | [产品需求文档 PRD V1.8 草案](02-prd.md) |
| 换多件衣服时什么时候出图？ | [修改中与生成后](assets/ui-concepts/a-batch-editor.png) |
| 选衣、搭配和衣橱入口放在哪里？ | [上传前后](assets/ui-concepts/a-home-modes.png) · [衣橱页参考，左侧结果页为旧版](assets/ui-concepts/a-results-wardrobe.png) |
| 如何用自己的衣服验证第一版？ | [第一轮体验测试单](03-first-test.md) |
| 衣橱只有四件衣服时能搭几套？ | [个人衣橱匹配实验](04-wardrobe-test.md) |
| 上身图和单品拆解如何放在一起？ | [展示方案对比图，已选右下角 D](assets/outfit-display-options.png) |

以后调整产品时，先在访谈记录中写下决定和原因，再同步更新 PRD 的功能与验收条件。体验测试单只记录真实观察。
