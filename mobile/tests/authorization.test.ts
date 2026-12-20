import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fastApi } from '../src/service.ts';

test('访问凭证过期时刷新一次，只重试被拒绝的请求', async (t) => {
  const api = fastApi('https://backend.invalid');
  const seen: string[] = [];
  api.setAuthorization(async (retry, token) => {
    if (retry) assert.equal(token, 'old');
    return retry ? 'new' : 'old';
  });
  t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    seen.push(new Headers(options.headers).get('Authorization')!);
    return new Response(null, { status: 401 });
  });
  await assert.rejects(api.list(), /重新登录/);
  assert.deepEqual(seen, ['Bearer old', 'Bearer new']);
});

test('切换账号后不以新身份重发旧账号的衣橱写入', async (t) => {
  const api = fastApi('https://backend.invalid');
  let requests = 0;
  api.setAuthorization(async () => 'first');
  t.mock.method(globalThis, 'fetch', async () => {
    requests++;
    api.setAuthorization(async () => 'second');
    return new Response(null, { status: 401 });
  });
  await assert.rejects(api.remove('item-123'), /账号已切换/);
  assert.equal(requests, 1);
});
