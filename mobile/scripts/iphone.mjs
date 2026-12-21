import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));

export function previewEnv(host) {
  if (!isIPv4(host) || !/^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(host)) {
    throw new Error(
      '请使用 Windows 测试窗口给出的内网 IPv4 地址，例如 npm run iphone -- 192.168.1.20',
    );
  }
  return {
    EXPO_PUBLIC_IPHONE_PREVIEW: '1',
    EXPO_PUBLIC_API_URL: 'http://' + host + ':8190',
    EXPO_NO_DOTENV: '1',
  };
}

function main() {
  const env = { ...process.env, ...previewEnv(process.argv[2]) };
  if (process.platform !== 'darwin') throw new Error('请在安装 Xcode 的 Mac 上运行此命令。');
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('请使用 Node.js 24。');
  for (const key of ['ARK_API_KEY', 'DEEPSEEK_API_KEY', 'OOTD_DATABASE_URL', 'OOTD_REDIS_URL'])
    delete env[key];

  function run(cmd, args, hint) {
    const child = spawnSync(cmd, args, { cwd: root, env, stdio: 'inherit' });
    if (child.status !== 0) throw new Error(hint);
  }
  run(
    'xcodebuild',
    ['-version'],
    '请打开完整 Xcode，完成首次安装并在设置中选择 Command Line Tools。',
  );
  run('xcrun', ['--sdk', 'iphoneos', '--show-sdk-version'], '请在 Xcode 安装 iOS SDK。');
  run('pod', ['--version'], '需要 CocoaPods。已安装 Homebrew 时可运行 brew install cocoapods。');
  const cli = 'node_modules/expo/bin/cli';
  if (!existsSync(resolve(root, cli))) run('npm', ['ci'], '请检查 npm 安装日志。');
  console.log('请用数据线连接并解锁 iPhone，在接下来的列表中选择你的真机。');
  run(
    process.execPath,
    [cli, 'run:ios', '--device'],
    '若签名失败，请按 IPHONE.md 的说明在 Xcode 选择 Personal Team 后重试。',
  );
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
