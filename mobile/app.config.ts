import type { ConfigContext, ExpoConfig } from 'expo/config';

// Apply the private LAN settings only to an explicitly requested device preview.
export default function configure({ config }: ConfigContext): ExpoConfig {
  if (process.env.EXPO_PUBLIC_IPHONE_PREVIEW !== '1') return config as ExpoConfig;
  const url = new URL(process.env.EXPO_PUBLIC_API_URL || '');
  const ip = url.hostname;
  if (
    url.href !== 'http://' + ip + ':8190/' ||
    !/^(10\.\d+|192\.168|172\.(1[6-9]|2[0-9]|3[01]))\.\d+\.\d+$/.test(ip)
  )
    throw new Error('需要指定 iPhone 测试服务的内网地址。');
  return {
    ...config,
    name: 'OOTD',
    slug: 'ootd-mobile',
    ios: {
      ...config.ios,
      bundleIdentifier: 'com.sqfaikp.ootd.preview',
      infoPlist: {
        ...config.ios?.infoPlist,
        NSLocalNetworkUsageDescription: '连接你的电脑，读取临时测试衣橱并保存本次搭配。',
        NSAppTransportSecurity: {
          NSAllowsLocalNetworking: true,
          NSExceptionDomains: { [ip]: { NSExceptionAllowsInsecureHTTPLoads: true } },
        },
      },
    },
  };
}
