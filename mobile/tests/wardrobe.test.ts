import { test } from 'node:test';
import assert from 'node:assert/strict';
import { samples, knit, type Item, type Session } from '../src/domain.ts';
import { searchWardrobe, matchWardrobe, recreate, originalSession } from '../src/wardrobe.ts';
import { pack, unpack } from '../src/archive.ts';

const jacket: Item = {
  id: 'photo-jacket',
  name: '黑色皮夹克',
  category: 'outerwear',
  uri: 'file:///jacket.jpg',
};
const tee: Item = { id: 'item-tee', name: '白色圆领 T 恤', category: 'top' };
const jeans: Item = { id: 'item-jeans', name: '蓝色直筒牛仔裤', category: 'bottom' };
const shoe: Item = { id: 'item-shoe', name: '黑色低帮皮鞋', category: 'footwear' };
const owned = [tee, jeans];
const target = [jacket, ...[tee, jeans, shoe].map((item, i) => ({ ...item, id: 'idea-' + i }))];
const look = {
  title: '城市休闲',
  items: target,
  reason: '黑白配色',
  rendered: 'data:image/jpeg;base64,previous',
};
function source(): Session {
  return {
    id: 'session',
    query: { main: jacket, owned, mode: 'free', text: '帮我搭配', noCamo: false },
    index: 1,
    looks: [{ title: '另一套', items: [knit, jeans], reason: '休闲' }, look],
  };
}

test('待购夹克固定，白 T 和牛仔裤来自实时衣橱，缺鞋不补造，不复用旧图', () => {
  const s = source();
  const match = matchWardrobe(s, owned);
  assert.equal(match.matched, 2);
  assert.deepEqual(match.missing, ['鞋履']);
  assert.equal(match.slots[0].external, true);
  const next = recreate(s, owned, {});
  assert.deepEqual(next.looks[0].items, [jacket, tee, jeans]);
  assert.equal(next.looks[0].rendered, undefined);
  assert.equal(next.query.mode, 'closet');
  assert.equal(next.query.owned.length, 2);
  assert.ok(!next.query.owned.includes(jacket));
  assert.deepEqual(s, source());
  const archive = unpack(
    pack({
      owned,
      preference: '',
      gapAnswers: {},
      session: next,
      history: [next, { ...s, index: 0 }],
      favorites: [],
    }),
  );
  const restored = originalSession(archive.session!, archive.history)!;
  assert.equal(restored.index, 1);
  assert.equal(restored.looks[1].rendered, look.rendered);
  assert.equal(originalSession(next, []), undefined);
  assert.equal(
    originalSession(next, [{ ...s, looks: [look, { ...look, items: [tee, shoe] }] }]),
    undefined,
  );
});

test('复刻按款式、颜色和版型排序，允许手动换同类或跳过鞋履', () => {
  const s = source();
  const pool = [samples[2], samples[1], shoe, ...owned];
  assert.deepEqual(matchWardrobe(s, pool).items, [jacket, tee, jeans, shoe]);
  assert.deepEqual(recreate(s, pool, { bottom: 'W03', footwear: null }).looks[0].items, [
    jacket,
    tee,
    samples[2],
  ]);
  assert.equal(matchWardrobe(s, [...pool, target[1]]).slots[1].item, target[1]);
});

test('排除条件、伪造编号、移出衣橱、跨品类修改必须在采用时重新核对', () => {
  const s = source();
  s.query.text = '不要皮鞋';
  s.query.noCamo = true;
  const pool = [...owned, shoe, samples[2]];
  assert.deepEqual(matchWardrobe(s, pool).items, [jacket, tee, jeans]);
  for (const choices of [
    { footwear: shoe.id },
    { bottom: 'W03' },
    { top: 'fake' },
    { bottom: tee.id },
    { top: target[1].id },
  ])
    assert.throws(() => recreate(s, pool, choices), /失效/);
  assert.throws(() => recreate(s, [tee], { bottom: jeans.id }), /失效/);
  assert.throws(
    () => recreate(s, [tee, { ...jeans, category: 'top' }], { bottom: jeans.id }),
    /失效/,
  );
  assert.throws(() => recreate(s, [], {}), /下装/);
  s.query.main = { ...jacket, fromWardrobe: true };
  assert.throws(() => recreate(s, pool, {}), /主单品/);
});

test('纯文字灵感与推断单品不视为用户库存，所有组合都只能使用当前衣橱', () => {
  for (const inferredMain of [true, false]) {
    const s = source();
    s.query.main = inferredMain ? jacket : undefined;
    s.query.inferredMain = inferredMain;
    for (let mask = 0; mask < 16; mask++) {
      const pool = samples.filter((_, i) => mask & (1 << i));
      const match = matchWardrobe(s, pool);
      if (match.issue) assert.throws(() => recreate(s, pool, {}));
      else {
        const next = recreate(s, pool, {});
        assert.ok(next.looks[0].items.every((x) => pool.includes(x)));
        assert.equal(next.query.main, undefined);
      }
    }
  }
});

test('衣橱可用多个关键词、编号、录入描述和分类组合筛选', () => {
  const pool = [...samples, { ...tee, details: '罗纹领口' }];
  assert.deepEqual(searchWardrobe(pool, 'all', '蓝 牛仔 下装'), [samples[0]]);
  assert.deepEqual(searchWardrobe(pool, 'top', 'w01'), []);
  assert.deepEqual(searchWardrobe(pool, 'all', 'w01'), [samples[0]]);
  assert.deepEqual(
    searchWardrobe(pool, 'top', 't恤 罗纹').map((x) => x.id),
    [tee.id],
  );
  assert.deepEqual(searchWardrobe(pool, 'all', '  '), pool);
});
