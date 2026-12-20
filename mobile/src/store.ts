import { create } from 'zustand';
import { appendTurn } from './conversation';
import type { GapAnswers } from './shopping';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { samples, type Item, type Query, type Session } from './domain';
import { endpoint, remote, stylist, ApiError, type Capabilities } from './service';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

type Saved = { owned: Item[]; preference: string; gapAnswers: GapAnswers };
type State = Saved & {
  ready: boolean;
  syncing: boolean;
  capabilities: Capabilities;
  warning: string;
  main?: Item;
  session?: Session;
  history: Session[];
  favorites: Session[];
  busy: boolean;
  promptTryOn: boolean;
  error: string;
  draft: string;
};
export const useStudio = create<State>(() => ({
  owned: remote ? [] : samples,
  syncing: false,
  capabilities: { deepseek: false, seedream: false },
  preference: '',
  gapAnswers: {},
  ready: false,
  warning: '',
  history: [],
  favorites: [],
  busy: false,
  promptTryOn: false,
  error: '',
  draft: '',
}));
export const update = useStudio.setState;
const get = useStudio.getState;
const storageKey = endpoint ? 'ootd.remote.v1.' + endpoint : 'ootd.mobile.v1';
// Use distinct credentials for each server. Never store the photo cache in SecureStore.
async function connect() {
  if (!remote || !endpoint) return;
  const key =
    'ootd.guest.' +
    Array.from(endpoint, (c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
  const web = Platform.OS === 'web';
  const existing = web ? await AsyncStorage.getItem(key) : await SecureStore.getItemAsync(key);
  const token = await remote.connect(existing);
  if (!existing) {
    if (web) await AsyncStorage.setItem(key, token);
    else await SecureStore.setItemAsync(key, token);
  }
}

export async function refreshWardrobe() {
  if (!remote || get().syncing) return;
  update({ syncing: true });
  try {
    await connect();
    const [rows, capabilities] = await Promise.all([remote.list(), remote.capabilities()]);
    update({ capabilities });
    const cached = new Map(get().owned.map((item) => [item.id, item]));
    const inventory = rows.map(({ id, name, category }) => ({
      id,
      name,
      category,
      uri: cached.get(id)?.uri,
      details: cached.get(id)?.details,
      keyword: samples.find((x) => x.id === id)?.keyword,
    }));
    await save({ owned: inventory });
  } catch (e) {
    update({ warning: e instanceof ApiError ? e.message : '同步失败，请检查本机存储后重试。' });
  } finally {
    update({ syncing: false });
  }
}
export async function loadWardrobe() {
  try {
    const data = await AsyncStorage.getItem(storageKey);
    if (data) {
      const { owned, preference, gapAnswers = {} } = JSON.parse(data) as Saved;
      if (!Array.isArray(owned)) throw Error();
      update({ owned, preference, gapAnswers });
    }
  } catch {
    update({ warning: '无法读取本机衣橱缓存。' });
  } finally {
    await refreshWardrobe();
    update({ ready: true });
  }
}
let writes = Promise.resolve();
export function save(changes: Partial<Saved>) {
  const next = { ...get(), ...changes };
  const { owned, preference } = next;
  const gapAnswers = { ...next.gapAnswers };
  if (changes.owned) {
    // A real entry supersedes the earlier self-report, even if it is later removed.
    for (const { category } of owned) if (category !== 'outerwear') delete gapAnswers[category];
  }
  update({ ...changes, gapAnswers });
  writes = writes
    .then(() => AsyncStorage.setItem(storageKey, JSON.stringify({ owned, preference, gapAnswers })))
    .then(() => update({ warning: '' }))
    .catch(() => update({ warning: '本机保存失败，更改仅在本次打开期间有效。' }));
  return writes;
}
export async function changeGarment(action: 'create' | 'edit' | 'remove', item: Item) {
  if (get().syncing) throw new ApiError('正在同步衣橱，请稍后再试。');
  update({ syncing: true });
  try {
    if (remote) {
      if (action === 'remove') await remote.remove(item.id);
      else await remote[action](item);
    }
    const owned = get().owned;
    if (action === 'create') await save({ owned: [item, ...owned] });
    else if (action === 'remove') await save({ owned: owned.filter((x) => x.id !== item.id) });
    else await save({ owned: owned.map((x) => (x.id === item.id ? item : x)) });
    if (action !== 'create' && get().main?.id === item.id)
      selectMain(action === 'edit' ? item : undefined);
  } finally {
    update({ syncing: false });
  }
}
let generation = 0;
export function selectMain(main?: Item) {
  generation++;
  update({ session: undefined, main, promptTryOn: false, busy: false, error: '', draft: '' });
}
export function openSession(session: Session) {
  generation++;
  update({
    session,
    main: session.query.main,
    promptTryOn: false,
    error: '',
    busy: false,
    draft: '',
  });
}
export function record(session: Session) {
  openSession(session);
  rememberEdit(session);
}
export function rememberEdit(session: Session) {
  update({
    session,
    history: [session, ...get().history.filter((s) => s.id !== session.id)].slice(0, 15),
  });
}
export function keyFor(s: Session) {
  return s.looks[s.index].items
    .map((i) => i.id)
    .sort()
    .join('|');
}
export function toggleFavorite(s: Session) {
  const rest = get().favorites.filter((f) => keyFor(f) !== keyFor(s));
  update({ favorites: rest.length === get().favorites.length ? [s, ...rest] : rest });
}
export async function recommend(query: Query, deepseek = false) {
  if (get().busy) return;
  const ticket = ++generation;
  const { draft, session } = get();
  update({ busy: true, draft: '', error: '' });
  try {
    const { looks, reply } = await stylist.recommend(query, deepseek, session);
    if (ticket !== generation) return;
    const id = session?.id ?? String(Date.now());
    if (reply) {
      const thread = session ?? {
        id,
        query: { ...query, text: '', main: query.inferredMain ? undefined : query.main },
        looks: [],
        index: 0,
      };
      record(appendTurn(thread, query.text, deepseek, reply));
      return;
    }
    if (!looks.length)
      throw Error(
        query.mode === 'closet'
          ? '衣橱中未找到符合条件的组合。请补录上衣或下装，或选择生成穿搭。'
          : '没有合适的方案，请换个描述。',
      );
    record(
      appendTurn(
        { query, looks, index: 0, id, deepseek, turns: session?.turns },
        query.text,
        deepseek,
      ),
    );
    // The prompt is transient. History, favorites and paging must never reopen it.
    if (query.main?.uri && get().capabilities.seedream) update({ promptTryOn: true });
  } catch (e) {
    if (ticket === generation)
      update({ error: e instanceof Error ? e.message : '请稍后重试。', busy: false, draft });
  }
}
