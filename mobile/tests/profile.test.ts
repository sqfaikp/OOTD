import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseProfile, draftFor, describeProfile } from '../src/profile.ts';
import { attachTryOn, adoptVersion, samples, queryFor, simulate } from '../src/domain.ts';
import { pack, unpack } from '../src/archive.ts';

test('四项选填，体重允许小数，其他字段不能进入画像', () => {
  const draft = { heightCm: ' 170 ', weightKg: '62,5', bodyType: '偏瘦', age: '31', budget: '100' };
  const profile = parseProfile(draft);
  assert.deepEqual(profile, { heightCm: 170, weightKg: 62.5, bodyType: '偏瘦', age: 31 });
  assert.deepEqual(parseProfile(draftFor(profile)), profile);
  assert.equal(describeProfile(profile), '170 cm · 62.5 kg · 偏瘦 · 31 岁');
  assert.deepEqual(parseProfile({ age: '18' }), { age: 18 });
  assert.equal(parseProfile({}), undefined);
  for (const field of [
    { age: '17' },
    { age: '20.1' },
    { heightCm: '0' },
    { weightKg: '68kg' },
    { bodyType: '注入' },
  ])
    assert.throws(() => parseProfile(field));
});

test('新画像另存试穿版本，清除画像后保留两张图且不残留原始数据', () => {
  const query = queryFor('通勤', samples);
  const first = attachTryOn({ query, looks: simulate(query), index: 0, id: 'id' }, 'first');
  const second = attachTryOn(first, 'second', 'revision');
  const profile = { heightCm: 168, weightKg: 66, age: 33 };
  const state = {
    owned: samples,
    preference: '',
    gapAnswers: {},
    history: [second],
    favorites: [],
    session: second,
    profile,
    profileRevision: 'revision',
  };
  const packed = pack(state);
  assert.deepEqual(unpack(packed).profile, profile);
  const cleared = pack({ ...state, profile: undefined, profileRevision: undefined }, packed);
  assert.doesNotMatch(cleared.json, /weightKg|heightCm|"age"/);
  const restored = unpack(cleared).session!;
  assert.equal(restored.looks[0].rendered, 'second');
  assert.equal(restored.looks[0].renderRevision, 'revision');
  const original = adoptVersion(restored, 0, samples);
  assert.equal(original.looks[0].rendered, 'first');
  assert.equal(original.looks[0].renderRevision, undefined);
});
