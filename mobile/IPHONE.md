# OOTD · iPhone 15 Pro 首次联调

在 M2 Mac 上编译 OOTD 并安装到自己的 iPhone。独立测试版标识为 `com.sqfaikp.ootd.preview`。使用 Mac 本地签名，无需 Expo Go。使用临时账号和免费搭配规则，不调用 DeepSeek 或 Seedream。

## 1. Windows 测试服务

1. Windows 电脑、Mac 和 iPhone 接入同一个可信家庭网络。在 iPhone 打开「设置 → Wi-Fi → 当前网络右侧的 ⓘ」，查看 IPv4 下的「IP 地址」。
2. 在 Windows 项目根目录双击「启动 OOTD iPhone 测试.cmd」，输入手机 IPv4 地址。保持窗口运行，记下它给出的 Mac 命令和临时密码。
3. 测试使用明文 HTTP，只用样图和临时密码。若防火墙拦截，仅对专用网络、指定手机来源和 TCP 8190 端口临时放行。不要关闭防火墙或转发公网端口。原来的 8189 服务可保持运行。

## 2. Mac 安装

1. 解压到新目录，用终端或 Codex 打开含 package.json 的 mobile 文件夹。使用 Node.js 24 近期版本和 CocoaPods。已安装 Homebrew 时可用 `brew install node@24 cocoapods` 补齐缺少的工具，按安装提示将 node@24 加入 PATH。
2. 打开 Xcode 完成首次初始化，确认 iOS SDK 已安装，在「Xcode → Settings → Accounts」添加 Apple 账号。用数据线连接并解锁 iPhone，信任这台电脑。在 Xcode 的 Devices and Simulators 中完成设备配对。在 iPhone「设置 → 隐私与安全性 → 开发者模式」中开启并重启。参见 [Apple 开发者模式说明](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)。
3. 在 mobile 目录执行 Windows 窗口给出的命令，例如 `npm run iphone -- 192.168.1.20`。命令中用 **Windows 电脑地址**。脚本检查 Xcode 和 CocoaPods，首次运行安装 npm 依赖，调用 [Expo 本地构建](https://docs.expo.dev/guides/local-app-development/)。从设备列表选择自己的 iPhone。保持 Metro 终端运行，首次构建需下载原生依赖。
4. 如果签名失败，用 `open ios/*.xcworkspace` 打开工程。在 OOTD target 的 Signing & Capabilities 中启用 Automatically manage signing，选择自己的 Personal Team。若标识冲突，改用自己的唯一 Bundle Identifier。回到终端重跑上一步的命令。免费个人签名有效期为 7 天，到期后重新构建安装，详见 [Apple 账号说明](https://developer.apple.com/help/account/basics/about-your-developer-account/)。

## 3. 真机验收

- 允许 OOTD 访问本地网络。看到「iPhone 联调」和预填的手机号后输入临时密码。若出现注册入口，核对 Metro 是否由本次 `npm run iphone` 命令启动。
- 确认衣橱中有 4 件测试样品。用无隐私的测试图检查相册与相机授权、拒绝和取消，确认主单品，测试衣橱搭配、文字生成和收藏。
- 检查灵动岛附近的顶部按钮、键盘遮挡、底部导航和全屏图片。检查「我的 → 同步数据」，保持后端运行，重新打开应用验证恢复。
- 连接失败时检查网络、局域网权限及手机 IP。手机 IP 改变时重启测试服务，使用新密码。电脑 IP 改变时在新解压目录用新地址重新生成工程。
- 结束时先在手机退出账号，再在 Windows 和 Mac 终端按 Ctrl+C。临时库和测试照片随 Windows 服务正常退出清除。手机缓存可通过删除测试 App 清理。原账号和 PostgreSQL 数据不受影响。
