import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  changeByText,
  attachTryOn,
  addPreview,
  adoptVersion,
  versionsOf,
  suggestions,
  queryFor,
  isItemChange,
  requestText,
  knit,
  simulate,
  samples,
  gaps,
  preview,
  verify,
  replaceItems,
  type Query,
  type Item,
  type Session,
} from '../src/domain.ts';
import { fastApi } from '../src/service.ts';
import { appendTurn, conversationContext, ruleText } from '../src/conversation.ts';

test('天气和实时需求启用搜索，用户提供温度或关闭联网时照常搭配', () => {
  const q = queryFor('根据杭州明天的天气，从衣橱推荐一套', samples);
  assert.equal(q.mode, 'closet');
  assert.equal(q.webSearch, true);
  assert.equal(queryFor('那上海呢？', samples, undefined, q).webSearch, true);
  assert.equal(queryFor('明天去北京出差，穿什么合适', samples).webSearch, true);
  assert.equal(queryFor('搜索最新穿搭趋势', samples).webSearch, true);
  assert.equal(queryFor('不用联网，杭州天气晴朗', samples).webSearch, false);
  assert.equal(queryFor('今天25度，上班怎么穿', samples).webSearch, false);
  assert.equal(queryFor('从我的衣橱里推荐一套', samples).webSearch, false);
});

test('只将来源留在本机当前对话，不发回历史；无搜索凭据时拒绝联网标记', async (t) => {
  const q = queryFor('杭州明天会下雨吗？', samples);
  const web = {
    checkedAt: '2026-12-20T10:00:00Z',
    sources: [{ url: 'https://example.org/forecast', title: '天气' }],
  };
  const client = fastApi('https://backend.invalid');
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const data = JSON.parse(String(init.body));
    assert.equal(data.query.webSearch, true);
    return Response.json({ looks: [], reply: '模拟预报', web: calls++ ? undefined : web });
  });
  const result = await client.recommend(q, true);
  assert.ok('reply' in result);
  const session = appendTurn(
    { query: q, id: 'id', index: 0, looks: [] },
    q.text,
    true,
    result.reply,
    result.web,
  );
  assert.deepEqual(session.turns?.[0].web, web);
  assert.doesNotMatch(JSON.stringify(conversationContext(session)), /forecast/);
  await assert.rejects(client.recommend(q, true), /可核实的联网来源/);
});

test('数字套数、中文套数与指代分开处理，追问可改数量', () => {
  const one = queryFor('今天通勤，只生成一套', samples);
  assert.equal(simulate(one).length, 1);
  assert.equal(queryFor('给我 1 套', samples).count, 1);
  assert.equal(queryFor('从衣柜搭一套', samples).count, 1);
  assert.equal(queryFor('能推荐一套吗', samples).intent, 'plan');
  const question = queryFor('为什么第一套这样穿？', samples, undefined, one);
  assert.equal(question.intent, 'ask');
  assert.equal(question.count, 1);
  assert.equal(queryFor('第二套为什么更好？', samples).count, undefined);
  assert.equal(queryFor('这一套', samples).count, undefined);
  const two = queryFor('改成两套', samples, undefined, question);
  assert.equal(verify(simulate(free), two).length, 2);
  assert.equal(queryFor('更休闲点', samples, undefined, two).count, 2);
  assert.equal(queryFor('恢复默认套数', samples, undefined, two).count, undefined);
});
test('记住最近六轮和当前选中的搭配，不包含图片或文件路径', () => {
  let s = attachTryOn({ ...start(free), index: 1 }, 'sensitive-render');
  for (let i = 0; i < 8; i++) s = appendTurn(s, '问题' + i, true, '回答' + i);
  const context = conversationContext(s);
  assert.equal(context.history.length, 6);
  assert.deepEqual(context.history[0], { user: '问题2', assistant: '回答2' });
  assert.match(context.current, /当前第2套 日系休闲/);
  assert.doesNotMatch(JSON.stringify(context), /sensitive-render|file:|base64/);
  assert.deepEqual(conversationContext(), { history: [], current: '' });
  s = appendTurn(s, '今天要上班，生成一套', false);
  assert.match(ruleText({ ...free, text: '调整一下' }, s), /上班/);
  assert.doesNotMatch(ruleText({ ...free, text: '换成运动风' }, s), /上班/);
});

const wardrobe: Query = { mode: 'closet', owned: samples, main: knit, text: '', noCamo: false };
test('穿搭要点随原始版本还原，换款后不沿用旧穿法', () => {
  const advice = { highlights: ['材质对比'], tip: '上衣下摆自然放松。' };
  const looks = verify([{ ...simulate(wardrobe)[0], advice }], wardrobe);
  const original = { ...start(wardrobe), looks };
  const modified = replaceItems(original, [knit, samples[2]], samples);
  assert.equal(modified.looks[0].advice, undefined);
  assert.deepEqual(adoptVersion(modified, 0, samples).looks[0].advice, advice);
  assert.equal(
    verify([{ ...looks[0], advice: { highlights: [123], tip: 'bad' } }], wardrobe)[0].advice,
    undefined,
  );
});
test('替换主单品照片后即使编号与样片相同，也不再展示旧样片', () => {
  const look = simulate(wardrobe)[0];
  assert.ok(preview(look.items));
  assert.equal(
    preview(look.items.map((i) => (i.id === knit.id ? { ...i, uri: 'file:///other.jpg' } : i))),
    undefined,
  );
});
test('主单品照片缺失时禁止降级为文字试穿', async () => {
  const main = { ...knit, id: 'photo-new', uri: 'file:///new.jpg' };
  await assert.rejects(
    fastApi('http://127.0.0.1').tryOn({ ...wardrobe, main }, [main, samples[0]]),
    /未提交试穿/,
  );
});
test('试穿结果跟随采用版本，换款后不复用旧图，恢复时无需再次生成', () => {
  const base = attachTryOn(start(wardrobe), 'first');
  const next = adoptVersion(addPreview(base, [knit, samples[2]], samples), 1, samples);
  assert.equal(next.looks[0].rendered, undefined);
  const rendered = attachTryOn(next, 'second');
  assert.equal(rendered.looks[1].rendered, undefined);
  assert.equal(adoptVersion(rendered, 0, samples).looks[0].rendered, 'first');
  assert.equal(adoptVersion(rendered, 1, samples).looks[0].rendered, 'second');
});
const free: Query = { ...wardrobe, mode: 'free', owned: [] };
const ids = (q: Query) => verify(simulate(q), q).map((l) => l.items.map((i) => i.id));
function start(query: Query): Session {
  return { id: 'session', index: 0, query, looks: verify(simulate(query), query) };
}

test('第二套批量换裤鞋只新增一个预览，采用与还原均保留原页和其他套', () => {
  const initial = { ...start(free), index: 1 };
  const original = initial.looks[1];
  const pants = suggestions.find((x) => x.id === 'p2')!;
  const shoes = suggestions.find((x) => x.id === 's4')!;
  const pending = addPreview(initial, [knit, pants, shoes], []);
  assert.equal(versionsOf(original).length, 1);
  assert.equal(versionsOf(pending.looks[1]).length, 2);
  assert.equal(pending.looks[1].items, original.items);
  assert.equal(preview(pending.looks[1].items), 'look1');
  const adopted = adoptVersion(pending, 1, []);
  assert.equal(adopted.index, 1);
  assert.equal(adopted.looks[0], initial.looks[0]);
  assert.equal(adopted.looks[2], initial.looks[2]);
  assert.equal(preview(adopted.looks[1].items), 'tailoredBlack');
  assert.equal(adopted.looks[1].items[2].keyword, shoes.keyword);
  const restored = adoptVersion(adopted, 0, []);
  assert.equal(restored.looks[1].reason, original.reason);
  assert.equal(preview(restored.looks[1].items), 'look1');
  assert.equal(versionsOf(restored.looks[1]).length, 2);
  assert.throws(() => adoptVersion(pending, 2, []));
});
test('预览和采用均重新核验库存，过滤迷彩、错误品类及替换主单品', () => {
  const s = start(wardrobe);
  const draft = [knit, samples[2]];
  const pending = addPreview(s, draft, samples);
  assert.throws(() => adoptVersion(pending, 1, [samples[0]]));
  assert.throws(() => addPreview(start({ ...wardrobe, noCamo: true }), draft, samples));
  assert.throws(() => addPreview(s, [samples[1], samples[2]], samples));
  assert.throws(() => addPreview(s, [knit, samples[3]], samples));
  assert.equal(preview(adoptVersion(pending, 1, samples).looks[0].items), 'camo');
});
test('本机照片保留在草稿和采用版本，远程建议不能注入图片路径', () => {
  const s = start(free);
  const photo = {
    id: 'photo-1',
    name: '短裤',
    uri: 'file:///test.jpg',
    category: 'bottom' as const,
  };
  const draft = [knit, photo, s.looks[0].items[2]];
  assert.equal(verify([{ ...s.looks[0], items: draft }], free)[0].items[1].uri, undefined);
  const applied = adoptVersion(addPreview(s, draft, []), 1, []);
  assert.equal(applied.looks[0].items[1].uri, photo.uri);
  assert.equal(preview(applied.looks[0].items), undefined);
});
test('文字换黑色帆布鞋只改第二套，之后仍可在编辑器恢复原版', () => {
  const changed = changeByText(start(free), '第二套换黑色帆布鞋', []);
  assert.equal(preview(changed.looks[1].items), 'denimBlack');
  assert.equal(preview(adoptVersion(changed, 0, []).looks[1].items), 'look1');
});

test('测试衣橱只有两条裤子，没有虚构鞋履或自动加入针织衫', () => {
  assert.deepEqual(ids(wardrobe), [
    ['knit', 'W01'],
    ['knit', 'W03'],
  ]);
  assert.deepEqual(gaps(samples), ['鞋履']);
  assert.equal(samples.length, 4);
  assert.equal(preview(simulate(wardrobe)[1].items), 'camo');
});
test('纯文字只用衣橱，四种上下装组合均有对应样片', () => {
  const q = queryFor('只用我的衣服，周末去看展', samples);
  assert.equal(q.mode, 'closet');
  assert.deepEqual(
    simulate(q).map((l) => preview(l.items)),
    ['owned1', 'owned0', 'owned3', 'owned2'],
  );
});
test('追问从衣柜选只使用现有库存，保留已选主单品，排除上轮文字推断的建议款', () => {
  const previous = queryFor('今天25度，上班穿黑色短夹克', samples);
  for (const text of ['从我衣柜里进行选择', '换成从我的衣橱挑裤子', '只用衣柜里的衣服']) {
    const q = queryFor(text, samples, previous.main, previous);
    assert.equal(isItemChange(text), false);
    assert.equal(q.mode, 'closet');
    assert.equal(q.main, undefined);
    assert.ok(simulate(q).length > 0);
    assert.ok(simulate(q).every((look) => look.items.every((item) => samples.includes(item))));
    assert.ok(requestText(q).includes('25度'));
    assert.equal(queryFor(text, samples, knit, free).main, knit);
    assert.equal(queryFor('不用我的衣柜，给我灵感', samples, undefined, q).mode, 'free');
  }
});
test('更换场景走重新搭配，指定换鞋仍可单独修改，历史文字有长度限制', () => {
  assert.equal(isItemChange('换一套适合通勤的'), false);
  assert.equal(isItemChange('第二套换双运动鞋'), true);
  const q = queryFor('新'.repeat(140), samples, undefined, { ...free, text: '旧'.repeat(140) });
  assert.ok(requestText(q).length <= 300);
  assert.equal(
    queryFor('可以迷彩', samples, undefined, { ...q, text: '不要迷彩' }).previousText,
    undefined,
  );
});
test('不要迷彩沿用到下一轮，没有可用库存就不返回搭配', () => {
  const q = queryFor('不要迷彩', samples, knit, wardrobe);
  assert.deepEqual(ids(queryFor('今天上班', samples, knit, q)), [['knit', 'W01']]);
  assert.deepEqual(ids({ ...q, owned: [samples[2]] }), []);
  assert.deepEqual(ids({ ...q, owned: [] }), []);
});
test('自由模式无需库存，保留同一件主单品并区分测试样片', () => {
  assert.deepEqual(
    simulate(free).map((l) => preview(l.items)),
    ['look0', 'look1', 'look2'],
  );
  for (const category of ['top', 'bottom', 'outerwear', 'footwear'] as const) {
    const main = { id: 'upload', name: '临时照片', category };
    const q = { ...free, main };
    assert.equal(ids(q).length, 3);
    for (const look of verify(simulate(q), q)) {
      assert.ok(look.items.includes(main));
      assert.equal(preview(look.items), undefined);
    }
  }
});
test('文字选择黑色短夹克，追问第二套只换鞋', () => {
  const s = start(queryFor('周末看展，想穿黑色短夹克', []));
  assert.equal(s.query.main?.name, '黑色短夹克');
  const changed = changeByText(s, '第二套换双运动鞋', []);
  assert.equal(changed.index, 1);
  assert.equal(changed.looks[0], s.looks[0]);
  assert.equal(changed.looks[2], s.looks[2]);
  assert.equal(changed.looks[1].items.at(-1)?.id, 's3');
  assert.deepEqual(changed.looks[1].items.slice(0, -1), s.looks[1].items.slice(0, -1));
  assert.throws(() => changeByText(s, '第六套换裤子', []));
});
test('库存匹配拒绝不存在的配件、替换主单品、重复类别和已移出记录', () => {
  const [look] = simulate(wardrobe);
  const fake: Item = { id: 'fake', category: 'footwear', name: '乐福鞋' };
  for (const items of [
    [...look.items, fake],
    [samples[1], samples[0]],
    [...look.items, samples[2]],
  ]) {
    assert.throws(() => verify([{ ...look, items }], wardrobe));
  }
  assert.throws(() => replaceItems(start(wardrobe), look.items, []));
  assert.throws(() => changeByText(start(wardrobe), '换双运动鞋', samples));
  const forged = { ...samples[0], name: '假名字' };
  assert.equal(verify([{ ...look, items: [knit, forged] }], wardrobe)[0].items[1], samples[0]);
});
test('枚举四件库存的全部子集和主单品，所有配搭都可追溯', () => {
  for (let mask = 0; mask < 16; mask++) {
    const owned = samples.filter((_, i) => mask & (1 << i));
    for (const main of [undefined, knit, ...owned])
      for (const noCamo of [false, true]) {
        if (noCamo && main?.name.includes('迷彩')) continue;
        for (const row of ids({ ...wardrobe, owned, main, noCamo })) {
          if (main) assert.ok(row.includes(main.id));
          assert.ok(row.every((id) => id === main?.id || owned.some((i) => i.id === id)));
          if (noCamo) assert.ok(!row.includes('W03'));
        }
      }
  }
});
test('FastAPI 只发送结构化资料并校验衣橱编号，不发送照片或路径', async (t) => {
  const q = { ...wardrobe, main: { ...knit, uri: 'file:///test/photo.jpg' } };
  const client = fastApi('https://backend.invalid/');
  let payload = '';
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://backend.invalid/v1/outfits');
    payload = String(init.body);
    return Response.json({
      looks: [{ title: '测试', reason: '测试', items: [{ id: 'knit' }, { id: 'unknown' }] }],
    });
  });
  await assert.rejects(client.recommend(q), /衣橱外/);
  assert.doesNotMatch(payload, /photo.jpg|file:|uri/);
  assert.equal(JSON.parse(payload).owned.length, 4);
});

test('排除外套时不把它推断为主单品，保留明确选择和原始请求', () => {
  const text = '白T，禁止外套和鞋子';
  const query = queryFor(text, samples);
  assert.equal(query.main?.id, 'text-tee');
  assert.equal(query.text, text);
  assert.equal(queryFor('不要外套但想穿白T', samples).main?.id, 'text-tee');
  assert.equal(queryFor('不要外套，帮我搭一套', samples).main, undefined);
  assert.equal(queryFor('不要外套，只配一条裤子', samples, knit).main, knit);
  assert.equal(queryFor('不要迷彩，想穿黑色短夹克', samples).main?.id, 'text-outer');
});
