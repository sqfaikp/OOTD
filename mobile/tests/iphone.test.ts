import assert from 'node:assert/strict';
import test from 'node:test';
import configure from '../app.config.ts';
import { previewEnv } from '../scripts/iphone.mjs';

test('iPhone preview accepts only private IPv4 and configures just the test host', () => {
  for (const address of [
    undefined,
    '0.0.0.0',
    '127.0.0.1',
    '172.15.1.1',
    '172.32.1.2',
    '192.168.1.999',
    '8.8.8.8',
    'example.com',
    '10.0.1.2/path',
  ]) {
    assert.throws(() => previewEnv(address));
  }
  const config = {
    name: 'OOTD',
    slug: 'ootd-mobile',
    ios: { bundleIdentifier: 'com.ootd.studio' },
  };
  const ctx = { config } as Parameters<typeof configure>[0];
  const original = process.env;
  try {
    process.env = { ...original, EXPO_PUBLIC_IPHONE_PREVIEW: '0' };
    assert.equal(configure(ctx), config);
    for (const host of ['10.0.0.3', '172.16.1.8', '172.31.1.8', '192.168.1.2']) {
      Object.assign(process.env, previewEnv(host));
      const ios = configure(ctx).ios!;
      assert.equal(ios.bundleIdentifier, 'com.sqfaikp.ootd.preview');
      const ats = ios.infoPlist!.NSAppTransportSecurity;
      assert.equal(ats.NSAllowsArbitraryLoads, undefined);
      assert.deepEqual(Object.keys(ats.NSExceptionDomains), [host]);
    }
    process.env.EXPO_PUBLIC_API_URL = 'http://example.com:8190';
    assert.throws(() => configure(ctx));
  } finally {
    process.env = original;
  }
});
