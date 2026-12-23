import fixture from '../assets/wardrobe.json' with { type: 'json' };

export const categories = {
  top: '上衣',
  outerwear: '外套',
  bottom: '下装',
  footwear: '鞋履',
} as const;
export type Category = keyof typeof categories;
export type Item = {
  fromWardrobe?: boolean;
  id: string;
  name: string;
  category: Category;
  uri?: string;
  keyword?: string;
  details?: string;
};
export type Mode = 'closet' | 'free';
export type Query = {
  webSearch?: boolean;
  mode: Mode;
  main?: Item;
  inferredMain?: boolean;
  owned: Item[];
  text: string;
  previousText?: string;
  count?: number;
  intent?: 'plan' | 'ask' | 'auto';
  noCamo: boolean;
};
export type StylingAdvice = { highlights: string[]; tip: string };
export type Version = {
  reason: string;
  items: Item[];
  rendered?: string;
  renderRevision?: string;
  advice?: StylingAdvice;
};
export type Look = Version & { title: string; versions?: Version[]; active?: number };
export type WebEvidence = { checkedAt: string; sources: { title: string; url: string }[] };
export type Session = {
  originalLook?: { sessionId: string; index: number; ids: string[] };
  turns?: {
    user: string;
    assistant: string;
    kind: 'plan' | 'reply';
    ai: boolean;
    web?: WebEvidence;
  }[];
  id: string;
  query: Query;
  looks: Look[];
  index: number;
  deepseek?: boolean;
};

export const samples: Item[] = fixture.items.map(({ id, name, category, features }) => ({
  id,
  name,
  category: category as Category,
  keyword: name + ' ' + features.join(' '),
}));
export const knit: Item = {
  id: 'knit',
  category: 'top',
  name: '灰色亨利领针织衫',
  keyword: '灰色 杂花 两扣 亨利领 罗纹针织衫',
};
const styles = [
  ['城市工装', '橄榄绿工装裤', '深棕短靴', '宽松工装裤搭配短靴，让下半身更有分量。'],
  ['日系休闲', '水洗蓝牛仔裤', '米白帆布鞋', '水洗蓝和米白色搭在一起，适合轻松逛展。'],
  ['简约通勤', '黑色直筒西裤', '黑色乐福鞋', '直筒裤线配低帮鞋，通勤时干净利落。'],
  ['复古运动', '藏青运动裤', '银灰运动鞋', '深蓝长裤配银灰跑鞋，适合需要多走路的周末。'],
];
export const suggestions: Item[] = styles.flatMap(([, pants, shoes], i) => [
  { id: 'p' + i, name: pants, category: 'bottom' as const, keyword: pants + ' 宽松直筒' },
  { id: 's' + i, name: shoes, category: 'footwear' as const },
]);
suggestions.push({
  id: 's4',
  name: '黑色帆布鞋',
  category: 'footwear',
  keyword: '黑色 低帮 白鞋头 帆布鞋',
});
export function eligible(q: Query) {
  return q.owned.filter((i) => i.id !== q.main?.id && !(q.noCamo && i.name.includes('迷彩')));
}
export function gaps(items: Item[]) {
  return (['top', 'bottom', 'footwear'] as const)
    .filter((c) => !items.some((i) => i.category === c))
    .map((c) => categories[c]);
}

function fromCloset(q: Query): Look[] {
  if (q.noCamo && q.main?.name.includes('迷彩')) return [];
  const pool = eligible(q);
  const find = (c: Category) => pool.filter((i) => i.category === c);
  const main = q.main;
  const tops = main?.category === 'top' ? [main] : find('top');
  const bottoms = main?.category === 'bottom' ? [main] : find('bottom');
  const outer = main?.category === 'outerwear' ? main : find('outerwear')[0];
  const shoe = main?.category === 'footwear' ? main : find('footwear')[0];
  const looks: Look[] = [];
  function add(top: Item | undefined, bottom: Item, layer?: Item) {
    const items = [layer, top, bottom, shoe].filter((i): i is Item => !!i);
    const camo = bottom.name.includes('迷彩');
    const reason = camo
      ? main?.id === 'knit'
        ? '迷彩图案和针织纹理叠加，视觉上更抢眼。'
        : '让迷彩成为重点，其他单品尽量简洁。'
      : bottom.id === 'W01'
        ? '水洗蓝有深浅层次，直筒裤型适合日常出门。'
        : '用' + bottom.name + '衔接上下身，先看整体比例。';
    looks.push({ items, title: layer ? '周末叠穿' : camo ? '户外工装' : '日常休闲', reason });
  }
  for (const top of tops.length ? tops : [undefined]) {
    if (!top && !outer) continue;
    for (const bottom of bottoms) {
      if (!top || main?.category === 'outerwear') add(top, bottom, outer);
      else if (!main && outer) {
        if (q.text.includes('看展')) {
          add(top, bottom, outer);
          add(top, bottom);
        } else {
          add(top, bottom);
          add(top, bottom, outer);
        }
      } else add(top, bottom);
      if (looks.length >= 6) return looks.slice(0, 6);
    }
  }
  return looks;
}
export function simulate(q: Query): Look[] {
  if (q.mode === 'closet') return fromCloset(q).slice(0, q.count ?? 6);
  const main = q.main ?? knit;
  const order = /运动|跑步/.test(q.text)
    ? [3, 1, 0]
    : /通勤|上班/.test(q.text)
      ? [2, 1, 0]
      : /看展|休闲|约会/.test(q.text)
        ? [1, 0, 2]
        : [0, 1, 2];
  if (q.count && q.count > 3)
    order.push(...styles.map((_, i) => i).filter((i) => !order.includes(i)));
  return order.slice(0, q.count ?? 3).map((i) => {
    const [title, , , reason] = styles[i];
    const top = i === 1 ? samples[1] : knit;
    const items = [
      main,
      ...(main.category === 'top' ? [] : [top]),
      ...suggestions.slice(2 * i, 2 * i + 2).filter((x) => x.category !== main.category),
    ];
    return {
      title,
      items,
      reason:
        main.category === 'bottom' || main.category === 'footwear'
          ? '保留' +
            main.name +
            '，用' +
            items
              .slice(1)
              .map((i) => i.name)
              .join('和') +
            '搭配。'
          : reason,
    };
  });
}
export function mainFromText(text: string): Item | undefined {
  // Remove exclusions before inferring an anchor, without changing the user's prompt.
  const exclusion = /(?:不要|不想要|不需要|不用|禁止|不穿|不加|不带|去掉|排除|别加)/;
  text = text
    .split(/[，,。；;！？!?]|(?=但|只想|想穿|帮我|保留|改成|换成|搭配一)/)
    .map((clause) => clause.split(exclusion, 1)[0])
    .join('，');
  if (/夹克|外套/.test(text))
    return {
      id: 'text-outer',
      category: 'outerwear',
      name: (text.includes('黑') ? '黑色' : '') + (text.includes('短') ? '短' : '') + '夹克',
    };
  if (/针织/.test(text)) return knit;
  if (/白[T恤]/i.test(text)) return { id: 'text-tee', category: 'top', name: '白色 T 恤' };
  if (/牛仔裤/.test(text)) return suggestions.find((x) => x.id === 'p1');
  if (/西裤/.test(text)) return suggestions.find((x) => x.id === 'p2');
  if (/运动鞋/.test(text)) return suggestions.find((x) => x.id === 's3');
  return undefined;
}
export function requestedMode(text: string): Mode | undefined {
  if (/(?:不用|不要用|不从|不限于|不局限于|跳过)(?:我|我的)?衣[柜橱]/.test(text)) return 'free';
  if (/衣[橱柜]|我的衣服|我已有的衣|只用/.test(text)) return 'closet';
  if (/灵感|自由生成/.test(text)) return 'free';
  return undefined;
}

export function isItemChange(text: string) {
  return (
    !isQuestion(text) &&
    !requestedCount(text) &&
    !requestedMode(text) &&
    /换|改成/.test(text) &&
    /鞋|靴|裤|下装/.test(text) &&
    !/场合|风格|不要迷彩/.test(text)
  );
}

export function requestedCount(text: string) {
  const compact = text.replace(/\s+/g, '');
  let count: number | undefined;
  for (const match of compact.matchAll(/([1-6一二两三四五六])套/g)) {
    if (match.index && /[第这那上下一另每哪\d]/.test(compact[match.index - 1])) continue;
    count = Number(match[1]) || '一二三四五六'.indexOf(match[1].replace('两', '二')) + 1;
  }
  return count;
}

export function isQuestion(text: string) {
  if (/为什么|为何|解释一下|还记得/.test(text)) return true;
  if (/生成|帮我搭|给我搭|重新搭|搭配一套|推荐一套|换一套/.test(text) || requestedCount(text))
    return false;
  return /为什么|为何|解释|怎么选|有什么区别|有什么讲究|怎么理解|理由|你还记得|我刚才|我之前|我说过|哪一?套|哪件|如何打理|怎么洗|怎么保养|可以吗|合适吗|好看吗|吗[？?。！!]*$/.test(
    text,
  );
}

export function wantsSearch(text: string, previousSearch = false) {
  if (/不(?:用|要|必|需要?)?(?:再)?(?:联网|搜索|上网)|关闭联网|离线/.test(text)) return false;
  return (
    /天气|气温|温度预报|预报|降水|降雨|下雨吗|下雪吗|会下[雨雪]|风力|几度|多少度|查一下|查查|联网|搜索|搜一下|实时|最新|当季流行|流行趋势|weather|forecast/i.test(
      text,
    ) ||
    (!/\d\s*(?:度|℃|°)/.test(text) &&
      /(?:今天|明天|后天|周末|下周).{1,10}(?:出差|旅行|旅游|怎么穿|穿什么)/.test(text)) ||
    (previousSearch && /^(那|换到|改成|后天|明天)|呢[？?]?$/.test(text))
  );
}

export function queryFor(
  text: string,
  owned: Item[],
  main?: Item,
  previous?: Query,
  explicit?: Mode,
  searchedLastTurn = previous?.webSearch,
): Query {
  const mode = explicit ?? requestedMode(text) ?? previous?.mode ?? 'free';
  const count = requestedCount(text);
  // An item inferred from a free-text example is not part of the user's inventory.
  const selected = previous?.inferredMain && previous.main === main ? undefined : main;
  const inferred = mode === 'free' && !selected ? (mainFromText(text) ?? main) : undefined;
  const noCamo =
    /不要迷彩|避开迷彩|不穿迷彩/.test(text) || (!!previous?.noCamo && !text.includes('可以迷彩'));
  return {
    mode,
    webSearch: wantsSearch(text, searchedLastTurn),
    count: count ?? (/默认套数|不限套数/.test(text) ? undefined : previous?.count),
    intent: explicit
      ? 'plan'
      : isQuestion(text)
        ? 'ask'
        : count || /生成|搭一套|帮我搭|换一套|再来|重新搭/.test(text)
          ? 'plan'
          : 'auto',
    owned,
    text,
    noCamo,
    main: selected ?? inferred,
    inferredMain: !!inferred,
    previousText:
      !explicit && text && previous?.text && previous.text !== text && !text.includes('可以迷彩')
        ? previous.text.slice(0, 140)
        : undefined,
  };
}

export function requestText(q: Query) {
  return q.previousText ? `上轮需求：${q.previousText}\n本轮优先：${q.text}` : q.text;
}

// Treat even remote recommendations as untrusted. Only resolve inventory by local ID.
export function verify(raw: unknown, q: Query): Look[] {
  if (q.noCamo && q.main?.name.includes('迷彩')) throw Error('主单品是迷彩款，请先换一件主单品。');
  if (!Array.isArray(raw)) throw Error('无法读取搭配结果');
  const catalog = [...eligible(q), ...(q.main ? [q.main] : [])];
  return raw.slice(0, q.count ?? (q.mode === 'free' ? 3 : 6)).map((row) => {
    if (
      !row ||
      typeof row.title !== 'string' ||
      typeof row.reason !== 'string' ||
      !Array.isArray(row.items) ||
      row.items.length < 2 ||
      row.items.length > 4
    )
      throw Error('搭配格式错误');
    const items: Item[] = row.items.map((piece: unknown) => {
      const x = piece as Item;
      if (!x || typeof x.id !== 'string' || !x.id) throw Error('无效单品');
      const local = catalog.find((i) => i.id === x.id);
      if (local) return local;
      if (q.mode === 'closet' || q.owned.some((i) => i.id === x.id))
        throw Error('搭配包含衣橱外或已排除的单品');
      if (
        typeof x.name !== 'string' ||
        !x.name.trim() ||
        !Object.hasOwn(categories, x.category) ||
        (q.noCamo && x.name.includes('迷彩'))
      )
        throw Error('无效建议');
      return {
        id: x.id,
        category: x.category,
        name: x.name,
        keyword: typeof x.keyword === 'string' ? x.keyword : undefined,
      };
    });
    if (q.main && !items.includes(q.main)) throw Error('未保留主单品');
    if (
      new Set(items.map((i) => i.category)).size !== items.length ||
      new Set(items.map((i) => i.id)).size !== items.length
    )
      throw Error('搭配中有重复单品');
    const advice = row.advice;
    const valid =
      typeof advice?.tip === 'string' &&
      advice.tip.length <= 140 &&
      Array.isArray(advice.highlights) &&
      advice.highlights.length <= 3 &&
      advice.highlights.every((label: unknown) => typeof label === 'string' && label.length <= 16);
    return {
      title: row.title,
      reason: row.reason,
      items,
      ...(valid ? { advice: { tip: advice.tip, highlights: advice.highlights } } : {}),
    };
  });
}
export function preview(items: Item[]) {
  if (items.some((item) => item.uri)) return undefined;
  const key = items
    .map((i) => i.id)
    .sort()
    .join('/');
  for (let i = 0; i < 4; i++) if (key === 'knit/p' + i + '/s' + i) return 'look' + i;
  if (key === 'knit/p1/s4') return 'denimBlack';
  if (key === 'knit/p2/s1') return 'tailoredWhite';
  if (key === 'knit/p2/s4') return 'tailoredBlack';
  if (key === 'W01/knit') return 'jeans';
  if (key === 'W03/knit') return 'camo';
  const index = fixture.looksLeftToRight.findIndex((ids) => [...ids].sort().join('/') === key);
  return index < 0 ? undefined : 'owned' + index;
}
export function versionsOf(look: Look): Version[] {
  return (
    look.versions ?? [
      {
        items: look.items,
        reason: look.reason,
        rendered: look.rendered,
        renderRevision: look.renderRevision,
        advice: look.advice,
      },
    ]
  );
}

function validateEdit(session: Session, items: Item[], owned: Item[]) {
  const { query, index, looks } = session;
  const original = looks[index];
  if (
    items.length !== original.items.length ||
    items.some((item, i) => item.category !== original.items[i].category)
  )
    throw Error('只能替换同类单品');
  const [checked] = verify([{ ...original, items }], { ...query, owned });
  // Only drafts created on this device may carry local photos. Never trust remote URIs.
  return checked.items.map((piece, i) => {
    if (piece.category !== original.items[i].category) throw Error('衣物类别已变更，请重新选择。');
    return query.mode === 'free' && items[i].uri && !piece.uri
      ? { ...piece, uri: items[i].uri }
      : piece;
  });
}

export function trimVersions(look: Look): Look {
  if (!look.versions || look.versions.length <= 6) return look;
  const removed = look.versions.length - 6;
  return {
    ...look,
    versions: [look.versions[0], ...look.versions.slice(-5)],
    active: Math.max(0, (look.active ?? 0) - removed),
  };
}

function withLook(session: Session, look: Look): Session {
  look = trimVersions(look);
  return { ...session, looks: session.looks.map((old, i) => (i === session.index ? look : old)) };
}

// Adding a preview must never change what is shown on the results page.
export function addPreview(session: Session, draft: Item[], owned: Item[]): Session {
  const look = session.looks[session.index];
  const items = validateEdit(session, draft, owned);
  const version = { items, reason: '已按你的选择调整，其他单品保持不变。' };
  return withLook(session, { ...look, versions: [...versionsOf(look), version] });
}

export function adoptVersion(session: Session, active: number, owned: Item[]): Session {
  const look = session.looks[session.index];
  const version = versionsOf(look)[active];
  if (!version) throw Error('找不到这个版本。');
  const items = validateEdit(session, version.items, owned);
  return withLook(session, {
    ...look,
    items,
    active,
    reason: version.reason,
    advice: version.advice,
    rendered: version.rendered,
    renderRevision: version.renderRevision,
  });
}

export function attachTryOn(session: Session, rendered: string, renderRevision?: string): Session {
  const look = session.looks[session.index];
  const versions = [...versionsOf(look)];
  const current = look.active ?? 0;
  // A new model is a separate version. Keep the previous paid image available.
  const active = look.rendered ? versions.length : current;
  versions[active] = { ...versions[current], rendered, renderRevision };
  return withLook(session, { ...look, rendered, renderRevision, versions, active });
}

export function replaceItems(session: Session, items: Item[], owned: Item[]) {
  const next = addPreview(session, items, owned);
  return adoptVersion(next, versionsOf(next.looks[next.index]).length - 1, owned);
}

// Small, deterministic follow-up vocabulary for the offline demo only.
export function changeByText(session: Session, text: string, owned: Item[]): Session {
  const page = text.match(/第([一二三四五六1-9])套/)?.[1];
  const index = page ? (Number(page) || '一二三四五六'.indexOf(page) + 1) - 1 : session.index;
  const look = session.looks[index];
  if (!look) throw Error('没有这一套，请检查套数。');
  const category = /鞋|靴/.test(text) ? 'footwear' : /裤|下装/.test(text) ? 'bottom' : undefined;
  if (!category) throw Error('请说清楚想换裤子还是鞋子。');
  const current = look.items.find((i) => i.category === category);
  if (!current) throw Error('本套没有这类单品，请先补录后重新搭配。');
  if (current.id === session.query.main?.id) throw Error('主单品已固定，请返回重新选择。');
  const pool =
    session.query.mode === 'closet' ? eligible({ ...session.query, owned }) : suggestions;
  const term = text.match(/运动鞋|帆布鞋|乐福鞋|短靴|西裤|牛仔裤|工装裤|运动裤|迷彩/)?.[0];
  const color = text.match(/黑色|米白|深棕|橄榄绿|水洗蓝|银灰|藏青/)?.[0];
  const next = pool.find(
    (i) =>
      i.id !== current.id &&
      i.category === category &&
      (!term || i.name.includes(term)) &&
      (!color || i.name.includes(color)),
  );
  if (!next) throw Error('没有符合要求的同类替代品，已保留当前搭配。');
  const updated = replaceItems(
    { ...session, index },
    look.items.map((i) => (i === current ? next : i)),
    owned,
  );
  return { ...updated, query: { ...updated.query, text } };
}
