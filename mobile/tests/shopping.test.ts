import assert from 'node:assert/strict';
import { test } from 'node:test';
import { knit, samples, simulate, queryFor, type Item, type Session } from '../src/domain.ts';
import {
  comparePurchase,
  selectPurchasePair,
  wardrobeGaps,
  asksAboutGaps,
} from '../src/shopping.ts';

function start(text = '', main: Item = knit): Session {
  const query = queryFor(text, samples, main);
  return { id: 'initial', query, looks: simulate(query), index: 0 };
}

test('购物对比按全部库存排序，不受只生成一套或库存顺序限制', () => {
  const extras: Item[] = Array.from({ length: 7 }, (_, n) => ({
    id: 'item-' + n,
    category: 'bottom',
    name: '第' + n + '条直筒裤',
  }));
  const stock = [
    ...extras,
    ...samples,
    { id: 'item-last', name: '黑色西裤', category: 'bottom' as const },
  ];
  const session = start('通勤只要一套');
  const { options } = comparePurchase(session, stock, '喜欢水洗');
  assert.equal(options.length, 10);
  assert.equal(options[0].item.id, 'item-last');
  assert.equal(options[1].item.id, 'W01');
  assert.equal(new Set(options.map((o) => o.item.id)).size, 10);
  assert.equal(session.looks.length, 1);
  assert.match(options.find((o) => o.item.id === 'W03')!.reason, /针织纹理/);
});

test('排除条件与衣橱移除生效，采用不会把待购主单品写入衣橱', () => {
  const session = start('不要迷彩');
  assert.deepEqual(
    comparePurchase(session, samples, '').options.map((o) => o.item.id),
    ['W01'],
  );
  assert.equal(comparePurchase(session, samples, '不要牛仔').options.length, 0);
  assert.throws(() => selectPurchasePair(session, samples.slice(1), '', 'W01'));
  const result = selectPurchasePair(session, samples, '', 'W01');
  assert.deepEqual(result.looks[0].items, [knit, samples[0]]);
  assert.equal(result.query.mode, 'closet');
  assert.equal(result.query.owned.includes(knit), false);
  assert.equal(result.looks[0].rendered, undefined);
});

test('只复用当前单品完全一致的试穿图，未匹配库存不补造单品', () => {
  const session = start('从我衣柜里选一套');
  session.looks[0].rendered = 'existing-image';
  const pairs = comparePurchase(session, samples, '').options;
  assert.equal(pairs[0].rendered, 'existing-image');
  assert.equal(pairs[1].rendered, undefined);
  assert.equal(comparePurchase(session, [], '').options.length, 0);
  const shoe = start('', { id: 'try', category: 'footwear', name: '布鞋' });
  assert.equal(comparePurchase(shoe, [samples[0]], '').options.length, 0);
});

test('未录入先询问，确认缺少才建议，已有同款、补录或无搭档时不推荐', () => {
  assert.ok(asksAboutGaps('帮我看看衣柜里还缺什么'));
  assert.ok(!asksAboutGaps('从我衣柜里选一套'));
  assert.equal(wardrobeGaps(samples, {}).length, 1);
  assert.equal(wardrobeGaps(samples, {})[0].suggestion, undefined);
  const shoes = wardrobeGaps(samples, { footwear: 'need' })[0].suggestion!;
  assert.deepEqual(
    shoes.partners.map((i) => i.id),
    ['W01', 'W03'],
  );
  assert.match(shoes.keyword, /帆布鞋/);
  assert.equal(wardrobeGaps(samples, { footwear: 'have' })[0].suggestion, undefined);
  assert.deepEqual(
    wardrobeGaps([...samples, { id: 's', name: '皮鞋', category: 'footwear' }], {
      footwear: 'need',
    }),
    [],
  );
  assert.ok(
    wardrobeGaps([], { top: 'need', bottom: 'need', footwear: 'need' }).every((g) => !g.suggestion),
  );
  const withoutTop = samples.filter((i) => i.category !== 'top');
  const gaps = wardrobeGaps(withoutTop, { top: 'need', footwear: 'need' });
  assert.deepEqual(
    gaps[0].suggestion!.partners.map((i) => i.id),
    ['W01', 'W03', 'W04'],
  );
});
