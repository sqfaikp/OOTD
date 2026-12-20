import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pack, unpack } from '../src/archive.ts';
import { attachTryOn, samples, queryFor, simulate } from '../src/domain.ts';

const main = { ...samples[1], uri: 'file:///temporary/photo.jpg' };
const query = queryFor(
  '通勤',
  [...samples, { ...main, id: 'removed', uri: 'file:///removed.jpg' }],
  main,
);
const session = attachTryOn(
  { id: 'chat', index: 0, query, looks: simulate(query) },
  'data:image/jpeg;base64,render',
);
const state = {
  owned: [main],
  preference: '',
  gapAnswers: {},
  session,
  history: [session],
  favorites: [session],
  promptTryOn: true,
  draft: 'private',
};

test('存档复用图片，排除旧库存、未发送草稿和付费确认状态', () => {
  const snapshot = pack(state);
  assert.equal(snapshot.media.size, 2);
  assert.doesNotMatch(snapshot.json, /file:|base64|promptTryOn|private|removed/);
  const restored = unpack(snapshot);
  assert.deepEqual(restored.session?.query.owned, [main]);
  assert.equal(restored.history[0].looks[0].rendered, session.looks[0].rendered);
  assert.equal(restored.favorites[0].looks[0].versions?.[0].rendered, session.looks[0].rendered);
  assert.deepEqual(pack(restored, snapshot), snapshot);
});

test('收藏保留历史试穿图，删除最后一处引用才回收，缺失媒体不覆盖原存档', () => {
  const first = pack(state);
  const second = pack({ ...state, session: undefined, history: [] }, first);
  assert.deepEqual(second.media, first.media);
  const last = pack({ ...state, session: undefined, history: [], favorites: [] }, second);
  assert.deepEqual([...last.media.values()], [main.uri]);
  assert.throws(() => unpack({ ...first, media: new Map() }));
});

test('仅问答的会话也可以恢复', () => {
  const chat = {
    ...session,
    looks: [],
    turns: [{ user: '通勤？', assistant: '建议衬衫', kind: 'reply' as const, ai: true }],
  };
  const restored = unpack(pack({ ...state, session: chat, history: [chat], favorites: [] }));
  assert.deepEqual(restored.session?.turns, chat.turns);
});
