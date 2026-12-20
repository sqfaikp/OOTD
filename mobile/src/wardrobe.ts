import { categories, verify, type Category, type Item, type Session } from './domain.ts';
import { excludedTerms } from './shopping.ts';

export type Selection = Partial<Record<Category, string | null>>;
const compact = (value: string) => value.toLowerCase().replace(/\s+/g, '');
const description = (item: Item) => compact([item.name, item.keyword, item.details].join(' '));

export function searchWardrobe(owned: Item[], filter: Category | 'all', text: string) {
  const terms = text.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return owned.filter((item) => {
    if (filter !== 'all' && item.category !== filter) return false;
    const fields = [item.id.toLowerCase(), categories[item.category], description(item)];
    return terms.every((term) => fields.some((field) => field.includes(term)));
  });
}

const styles = [
  '牛仔',
  '西裤',
  '工装',
  '运动',
  '短裤',
  '半裙',
  '长裙',
  '卫衣',
  '衬衫',
  '针织',
  't恤',
  '毛衣',
  '夹克',
  '西装',
  '羽绒',
  '风衣',
  '帆布',
  '板鞋',
  '乐福',
  '皮鞋',
  '靴',
  '跑鞋',
];
const features = [
  '直筒',
  '阔腿',
  '锥形',
  '修身',
  '宽松',
  '短款',
  '长款',
  '短袖',
  '长袖',
  '高领',
  '圆领',
  '低帮',
  '高帮',
  '条纹',
  '迷彩',
  '格纹',
  '印花',
];
const colors = ['黑', '白', '灰', '蓝', '藏青', '棕', '绿', '红', '米色', '卡其', '粉', '黄', '紫'];

function similarity(target: Item, item: Item) {
  if (target.id === item.id) return { score: 100, note: '衣橱原件' };
  if (compact(target.name) === compact(item.name)) return { score: 90, note: '同名同类' };
  const a = description(target),
    b = description(item);
  const shared = (words: string[]) => words.find((word) => a.includes(word) && b.includes(word));
  const style = shared(styles),
    color = shared(colors),
    feature = shared(features);
  const score = (style ? 8 : 0) + (color ? 4 : 0) + (feature ? 2 : 0);
  const note = [
    style === 't恤' ? 'T 恤' : style,
    color && (color.length === 1 ? color + '色' : color),
    feature,
  ].filter(Boolean);
  return { score, note: note.length ? note.join('、') : '同类备选' };
}

// Suggestions supply a target only. Every wearable substitute comes from live inventory.
export function matchWardrobe(session: Session, owned: Item[], selection: Selection = {}) {
  const { query, looks, index } = session;
  const original = looks[index];
  const main = query.inferredMain ? undefined : query.main;
  const excluded = excludedTerms([query.previousText, query.text].join(' '));
  if (query.noCamo) excluded.push('迷彩');
  const allowed = (item: Item) => !excluded.some((term) => description(item).includes(term));
  const slots = original.items.map((target) => {
    const fixed = target.id === main?.id;
    const existing = owned.find((x) => x.id === target.id);
    const external =
      fixed &&
      !existing &&
      !main?.fromWardrobe &&
      !/^W0[1-4]$/.test(target.id) &&
      !target.id.startsWith('item-');
    const options = owned
      .filter((x) => x.category === target.category && x.id !== main?.id && allowed(x))
      .map((item) => ({ item, ...similarity(target, item) }))
      .sort((a, b) => b.score - a.score);
    const requested = selection[target.category];
    const match =
      requested === undefined ? options[0] : options.find((x) => x.item.id === requested);
    const locked = external ? main : existing;
    const item = fixed
      ? locked?.category === target.category && allowed(locked)
        ? locked
        : undefined
      : match?.item;
    const note = fixed
      ? external
        ? target.id === 'knit'
          ? '示例主单品 · 未入橱'
          : '待购主单品 · 未入橱'
        : '衣橱主单品'
      : match?.note;
    return { target, fixed, external, item, options, note, skipped: !fixed && requested === null };
  });
  const items = slots.flatMap((s) => (s.item ? [s.item] : []));
  const matched = slots.filter((s) => s.item && !s.external).length;
  const missing = slots.filter((s) => !s.item).map((s) => categories[s.target.category]);
  const issue = slots.some((s) => s.fixed && !s.item)
    ? '主单品已移出、改变类别或与条件冲突，请重新选择。'
    : slots.some((s) => !s.fixed && selection[s.target.category] && !s.item)
      ? '选择的衣物已失效，请重新选择。'
      : !items.some((x) => x.category === 'bottom')
        ? '还需一件下装才能组成搭配。'
        : !items.some((x) => x.category === 'top' || x.category === 'outerwear')
          ? '还需一件上衣或外套才能组成搭配。'
          : '';
  return { slots, items, matched, missing, issue };
}

export function recreate(session: Session, owned: Item[], selection: Selection): Session {
  const { slots, items, issue, missing, matched } = matchWardrobe(session, owned, selection);
  if (issue) throw Error(issue);
  const source = session.looks[session.index];
  const main = slots.find((s) => s.fixed)?.item;
  const query = {
    ...session.query,
    mode: 'closet' as const,
    main,
    owned,
    count: 1,
    inferredMain: false,
    text: '衣橱复刻 · ' + source.title,
    previousText: session.query.text,
    webSearch: false,
  };
  const reason =
    '使用衣橱中的 ' +
    matched +
    ' 件单品' +
    (slots.some((s) => s.external) ? '和选定的外部主单品' : '') +
    '。' +
    (missing.length ? '未加入' + missing.join('、') + '。' : '');
  const [look] = verify([{ title: '衣橱复刻', reason, items }], query);
  return {
    id: 'recreate-' + Date.now(),
    query,
    index: 0,
    looks: [look],
    originalLook: {
      sessionId: session.id,
      index: session.index,
      ids: source.items.map((i) => i.id),
    },
  };
}

export function originalSession(session: Session, history: Session[]) {
  const ref = session.originalLook;
  if (!ref) return;
  const original = history.find((s) => {
    if (s.id !== ref.sessionId) return false;
    const items = s.looks[ref.index]?.items;
    return items?.length === ref.ids.length && items.every((x, i) => x.id === ref.ids[i]);
  });
  if (original) return { ...original, index: ref.index };
}
