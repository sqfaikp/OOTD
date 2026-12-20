import {
  categories,
  requestText,
  simulate,
  verify,
  type Item,
  type Query,
  type Look,
  type Session,
  type WebEvidence,
} from './domain.ts';
import { conversationContext, ruleAnswer, ruleText } from './conversation.ts';
import type { Profile } from './profile.ts';

export type Capabilities = { deepseek: boolean; seedream: boolean };
type Identified = Pick<Item, 'name' | 'category' | 'details'>;
type Reference = Pick<Item, 'id' | 'name' | 'category' | 'details'> & { image?: string };
function consent() {
  return { confirmed: true, requestId: Date.now() + '-' + Math.random().toString(36).slice(2) };
}

export interface Stylist {
  recommend(
    query: Query,
    deepseek?: boolean,
    session?: Session,
  ): Promise<{ looks: Look[]; reply?: string; web?: WebEvidence }>;
  identify(image: string): Promise<Identified>;
  tryOn(query: Query, items: Reference[], profile?: Profile): Promise<string>;
}
const unavailable = async (): Promise<never> => {
  throw Error('本版本暂未开放此功能');
};
const local: Stylist = {
  async recommend(query, _deepseek, session) {
    await new Promise((resolve) => setTimeout(resolve, 280));
    if (query.intent === 'ask') return { looks: [], reply: ruleAnswer(query, session) };
    return { looks: verify(simulate({ ...query, text: ruleText(query, session) }), query) };
  },
  identify: unavailable,
  tryOn: unavailable,
};

const describe = ({ id, name, category }: Item) => ({ id, name, category });
export class ApiError extends Error {}
export function fastApi(base: string) {
  let token = '';
  async function request<T>(
    path: string,
    method = 'GET',
    body?: unknown,
    timeout = 15000,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const headers: Record<string, string> = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (token) headers.Authorization = 'Bearer ' + token;
      const res = await fetch(base.replace(/\/$/, '') + '/v1/' + path, {
        method,
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (res.status === 401) throw new ApiError('访客凭证已失效，请检查服务地址和数据库。');
      if (res.status === 409) throw new ApiError('衣橱资料有变化，请在衣橱页刷新。');
      if (res.status === 422) throw new ApiError('请检查单品资料、参考图和搭配条件。');
      if (res.status === 429) {
        const problem = await res.json().catch(() => null);
        throw new ApiError(
          typeof problem?.detail === 'string' && problem.detail.length < 120
            ? problem.detail
            : '请勿重复提交同一请求。',
        );
      }
      if (res.status === 503) throw new ApiError('后端未启用此模型，请在衣橱页刷新。');
      if (res.status === 502) {
        const stage =
          path === 'try-ons'
            ? 'Seedream 试穿'
            : path === 'garments/identify'
              ? 'DeepSeek 识图'
              : 'DeepSeek 搭配';
        const problem = await res.json().catch(() => null);
        const detail =
          typeof problem?.detail === 'string' && problem.detail.length < 120
            ? problem.detail
            : '模型服务异常，请先核对用量。';
        throw new ApiError(stage + '失败。' + detail);
      }
      if (!res.ok) throw new ApiError('服务暂时不可用，请稍后重试。');
      return res.status === 204 ? (undefined as T) : await res.json();
    } catch (e) {
      if (e instanceof ApiError) throw e;
      if (timeout > 15000)
        throw new ApiError('请求中断，服务可能已计费。请核对用量后再决定是否重试。');
      throw new ApiError('无法连接 OOTD 服务，请检查网络或启动后端。');
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    async connect(existing?: string | null) {
      token = existing || '';
      if (!token) {
        const guest = await request<{ token: string }>('sessions', 'POST', {
          includeSamples: true,
        });
        if (!guest.token) throw new ApiError('无法创建访客衣橱。');
        token = guest.token;
      }
      return token;
    },
    capabilities: () => request<Capabilities>('capabilities'),
    list: () => request<Item[]>('garments'),
    create: (item: Item) => request<Item>('garments', 'POST', describe(item)),
    edit: ({ id, name, category }: Item) =>
      request<Item>('garments/' + encodeURIComponent(id), 'PUT', { name, category }),
    remove: (id: string) => request<void>('garments/' + encodeURIComponent(id), 'DELETE'),
    async recommend(q: Query, deepseek = false, session?: Session) {
      if (!deepseek && q.intent === 'ask') return { looks: [], reply: ruleAnswer(q, session) };
      const query = {
        text: deepseek ? q.text : q.mode === 'closet' ? requestText(q) : ruleText(q, session),
        count: q.count,
        ...(deepseek && {
          intent: q.intent,
          webSearch: !!q.webSearch,
          ...conversationContext(session),
        }),
        mode: q.mode,
        noCamo: q.noCamo,
        main: q.main && describe(q.main),
        mainDetails: q.main?.details || '',
        owned: q.mode === 'closet' ? q.owned.map(({ id }) => ({ id })) : [],
      };
      const result = await request<{ looks: unknown; reply?: string; web?: WebEvidence }>(
        deepseek ? 'ai/outfits' : 'outfits',
        'POST',
        deepseek ? { ...consent(), query } : query,
        deepseek ? 70000 : 15000,
      );
      const web = deepseek && q.webSearch ? result.web : undefined;
      if (
        deepseek &&
        q.webSearch &&
        (!web ||
          !Array.isArray(web.sources) ||
          !web.sources.length ||
          !Number.isFinite(Date.parse(web.checkedAt)) ||
          web.sources.some(
            (s) =>
              !s ||
              typeof s.title !== 'string' ||
              typeof s.url !== 'string' ||
              !/^https:\/\/[^\s@/]+(?:\/|$)/i.test(s.url),
          ))
      )
        throw new ApiError('本次没有取得可核实的联网来源，已保留原选择。');
      if (
        deepseek &&
        q.intent !== 'plan' &&
        typeof result.reply === 'string' &&
        result.reply.trim()
      ) {
        return { looks: [], reply: result.reply.trim().slice(0, 600), ...(web && { web }) };
      }
      if (q.intent === 'ask') throw new ApiError('没有收到文字回答，已保留原搭配。');
      return { looks: verify(result.looks, q), ...(web && { web }) };
    },
    async identify(image: string) {
      const data = await request<Identified>(
        'garments/identify',
        'POST',
        { ...consent(), image },
        70000,
      );
      if (!data?.name || !Object.hasOwn(categories, data.category))
        throw new ApiError('识别失败，请手动填写。');
      return { name: data.name, category: data.category, details: data.details };
    },
    async tryOn(q: Query, items: Reference[], profile?: Profile) {
      if (q.main?.uri && !items.some((item) => item.id === q.main?.id && item.image)) {
        throw new ApiError('没有读取到主单品照片，请重新选图。未提交试穿。');
      }
      const data = await request<{ image: string }>(
        'try-ons',
        'POST',
        {
          ...consent(),
          profile,
          mode: q.mode,
          mainId: q.main?.id,
          items: items.map(({ id, category, name, details, image }) => ({
            id,
            category,
            name,
            details,
            image,
          })),
        },
        170000,
      );
      if (!data?.image?.startsWith('data:image/jpeg;base64,'))
        throw new ApiError('试穿图无效，请先核对用量。');
      return data.image;
    },
  };
}
export const endpoint: string | undefined = process.env.EXPO_PUBLIC_API_URL?.trim().replace(
  /\/$/,
  '',
);
export const remote = endpoint ? fastApi(endpoint) : undefined;
export const isDemo = !remote;
export const stylist: Stylist = remote ?? local;
