import assert from 'node:assert/strict';
import test from 'node:test';
import type { Library } from '../src/archive.ts';
import type { Session } from '../src/domain.ts';
import { mergeLibrary, mediaRefs, normalize } from '../src/sync.ts';

const session = (id: string): Session => ({
  id,
  index: 0,
  query: { mode: 'free', owned: [], noCamo: false, text: '通勤' },
  looks: [{ title: id, items: [{ id, name: '衬衫', category: 'top' }], reason: '搭配' }],
});
const empty = (): Library => ({
  owned: [],
  history: [],
  favorites: [],
  gapAnswers: {},
  preference: '',
});

test('merge independent edits and honor remote removals without recreating inventory', () => {
  const base = empty();
  base.history = [session('old'), session('gone')];
  base.owned = [{ id: 'item-old', name: '白衬衫', category: 'top', uri: 'image1' }];
  const local = { ...base, history: [session('local'), session('gone')], profile: { age: 27 } };
  const server = { ...empty(), history: [session('remote'), session('old')], preference: '通勤' };
  const next = mergeLibrary(base, local, server);
  assert.deepEqual(
    next.history.map((x) => x.id),
    ['local', 'remote'],
  );
  assert.deepEqual(next.owned, []);
  assert.equal(next.profile?.age, 27);
  assert.equal(next.preference, '通勤');
  assert.deepEqual(mergeLibrary(next, next, next), next);
});

test('old devices cannot re-upload a removed render by editing its conversation', () => {
  const server = { ...empty(), history: [session('1')] };
  const base = structuredClone(server);
  base.history[0].looks[0].rendered = 'expired';
  const local = structuredClone(base);
  local.history[0].query.text = '换鞋';
  local.session = local.history[0];
  const merged = mergeLibrary(base, local, server);
  assert.equal(merged.session?.query.text, '换鞋');
  assert.equal(mediaRefs(merged).size, 0);
});

test('retain 50 conversations, original version and last five edits', () => {
  const history = Array.from({ length: 51 }, (_, i) => session(String(i)));
  const look = history[0].looks[0];
  look.versions = Array.from({ length: 9 }, (_, i) => ({ items: look.items, reason: String(i) }));
  look.active = 7;
  const result = mergeLibrary(undefined, { ...empty(), history }, empty());
  assert.equal(result.history.length, 50);
  const trimmed = normalize(result.history[0]).looks[0];
  assert.deepEqual(
    trimmed.versions?.map((x) => x.reason),
    ['0', '4', '5', '6', '7', '8'],
  );
  assert.equal(trimmed.active, 4);
});
