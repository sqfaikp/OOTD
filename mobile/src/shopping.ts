import { categories, eligible, verify, type Item, type Session } from './domain.ts';
import { appendTurn } from './conversation.ts';

const basics = ['top', 'bottom', 'footwear'] as const;
type Basic = (typeof basics)[number];
export type GapAnswers = Partial<Record<Basic, 'have' | 'need'>>;

export function asksAboutGaps(text: string) {
  return /衣[柜橱].{0,8}(缺什么|还缺|缺少|缺口|添置|需要补)|分析.{0,4}缺口|我还缺什么衣服/.test(
    text,
  );
}

// A user confirmation is never itself a garment record.
export function wardrobeGaps(owned: Item[], answers: GapAnswers) {
  const pool = (category: Item['category']) => owned.filter((item) => item.category === category);
  const tops = pool('top'),
    bottoms = pool('bottom'),
    outer = pool('outerwear');
  const suggestions = {
    top: {
      name: '纯色圆领白 T 恤',
      keyword: '纯白 圆领 短袖 T恤 常规版',
      partners: [...bottoms, ...outer],
      reason: '单穿可以配下装，叠穿时也能给外套做内搭。',
    },
    bottom: {
      name: '深蓝直筒牛仔裤',
      keyword: '深蓝 牛仔裤 直筒 纯色',
      partners: [...tops, ...outer],
      reason: '深蓝色能衬托浅色上衣，直筒裤脚也方便搭低帮鞋。',
    },
    footwear: {
      name: '米白低帮帆布鞋',
      keyword: '米白 低帮 帆布鞋 简约 纯色',
      partners: bottoms,
      reason: '浅色鞋能提亮深色裤装，纯色鞋面也不会和印花下装抢眼。',
    },
  };
  return basics
    .filter((category) => !pool(category).length)
    .map((category) => {
      const proposal = suggestions[category];
      const answer = answers[category];
      return {
        category,
        label: categories[category],
        answer,
        suggestion: answer === 'need' && proposal.partners.length ? proposal : undefined,
      };
    })
    .sort((a, b) => (b.suggestion?.partners.length ?? 0) - (a.suggestion?.partners.length ?? 0));
}

const print = /迷彩|印花|条纹|格纹|图案/;
const neutral = /黑|白|灰|米色|深蓝|藏青/;
const exclusions =
  /(?:不要|避开|不穿|不想穿|不喜欢|排除)(?:穿|选|用)?(迷彩|牛仔|工装|西裤|运动|印花|短裤|长裤|黑色|白色|蓝色|灰色|亮色|条纹|格纹|皮鞋|靴子|帆布鞋|凉鞋|衬衫|卫衣|夹克|外套)/g;

export function excludedTerms(text: string) {
  return [...text.matchAll(exclusions)].map((match) => match[1]);
}

function score(main: Item, item: Item, text: string, preference: string) {
  const name = item.name;
  const formal = /通勤|商务|上班|面试/.test(text);
  const street = /工装风|街头|户外/.test(text);
  const motifs = print.test(name);
  const preferred = [
    '水洗',
    '牛仔',
    '直筒',
    '工装',
    '西裤',
    '休闲',
    '衬衫',
    '针织',
    '宽松',
    '黑色',
    '白色',
    '深蓝',
    '迷彩',
  ].find((word) => name.includes(word) && preference.includes(word));
  let points = neutral.test(name) ? 1 : 0;
  const reasons: string[] = [];
  if (formal && /西裤|衬衫|西装/.test(name)) {
    points += 6;
    reasons.push('利落的线条更贴合通勤场合。');
  }
  if (street && /工装|迷彩/.test(name)) {
    points += 5;
    reasons.push('工装细节呼应你想要的风格。');
  }
  if (preferred) {
    points += 3;
    reasons.push('符合你偏好的「' + preferred + '」。');
  }
  if (motifs) {
    points -= print.test(main.name) || formal ? 4 : 1;
    reasons.push(
      /迷彩/.test(name) && /针织/.test(main.name)
        ? '迷彩图案与针织纹理叠加，更抢眼。'
        : print.test(main.name)
          ? '两件都有图案，视觉上更繁复。'
          : '这件的图案会成为整套的重点。',
    );
  } else if (print.test(main.name)) {
    points += 2;
    reasons.push('能把视觉重点留给主单品的图案。');
  } else if (/水洗/.test(name) && /牛仔/.test(name)) {
    points += 2;
    reasons.push('水洗蓝有深浅层次，适合日常出门。');
  } else if (neutral.test(name)) {
    reasons.push('基础色容易和主单品协调，适合日常轮换。');
  }
  if (/宽松|阔腿/.test(name) && /宽松|廓形/.test(main.name)) {
    points--;
    reasons.push('上下都偏宽松，建议露出腰线。');
  }
  return {
    points,
    reason: reasons.slice(0, 2).join('') || '可用这件补齐搭配，先试试两件的长度比例。',
  };
}

export function comparePurchase(session: Session, owned: Item[], preference: string) {
  const { query, looks, index } = session;
  const look = looks[index];
  const inventory = new Map(owned.map((item) => [item.id, item]));
  const target = query.main ?? look.items.find((i) => !inventory.has(i.id)) ?? look.items[0];
  const main = inventory.get(target.id) ?? target;
  const category: Item['category'] = main.category === 'bottom' ? 'top' : 'bottom';
  const text = [query.previousText, query.text].join(' ');
  const excluded = excludedTerms(preference + ' ' + text);
  const pool = eligible({ ...query, owned, main }).filter(
    (i) => !excluded.some((word) => i.name.includes(word)),
  );
  const top = pool.find((i) => i.category === 'top');
  // Rank the entire inventory before choosing the first two, independently of chat's look count.
  const options = pool
    .filter((i) => i.category === category && (main.category !== 'footwear' || top))
    .map((item) => {
      const items = [
        main,
        ...(top && (main.category === 'outerwear' || main.category === 'footwear') ? [top] : []),
        item,
      ];
      const existing = looks.find(
        (l) =>
          l.items.length === items.length &&
          l.items.every((x) =>
            items.some((y) => x.id === y.id && x.uri === y.uri && x.name === y.name),
          ),
      );
      return {
        item,
        items,
        rendered: existing?.rendered,
        renderRevision: existing?.renderRevision,
        ...score(main, item, text, preference),
      };
    })
    .sort((a, b) => b.points - a.points);
  return { main, category, options, ownedMain: inventory.has(main.id) };
}

export function selectPurchasePair(
  session: Session,
  owned: Item[],
  preference: string,
  id: string,
): Session {
  const { main, options } = comparePurchase(session, owned, preference);
  const choice = options.find((o) => o.item.id === id);
  if (!choice) throw Error('衣橱已变化，请重新选择。');
  const query = {
    ...session.query,
    owned,
    main,
    mode: 'closet' as const,
    count: 1,
    text: '用' + choice.item.name + '搭配',
    inferredMain: false,
  };
  const [look] = verify([{ title: '衣橱试配', items: choice.items, reason: choice.reason }], query);
  return appendTurn(
    {
      ...session,
      id: String(Date.now()),
      query,
      index: 0,
      deepseek: false,
      looks: [{ ...look, rendered: choice.rendered, renderRevision: choice.renderRevision }],
    },
    query.text,
    false,
  );
}
