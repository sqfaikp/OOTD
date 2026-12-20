import { create } from 'zustand';
import { appendTurn } from './conversation';
import { localId, pack, unpack, type Library, type Snapshot } from './archive';
import { readLibrary, writeLibrary } from './libraryStorage';
import { describeProfile, type Profile } from './profile';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { samples, type Item, type Query, type Session } from './domain';
import { endpoint, remote, stylist, ApiError, type Capabilities } from './service';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

type State = Library & {
  ready: boolean;
  syncing: boolean;
  capabilities: Capabilities;
  warning: string;
  storageWarning: string;
  main?: Item;
  busy: boolean;
  promptTryOn: boolean;
  error: string;
  draft: string;
};
export const useStudio = create<State>(() => ({
  owned: [],
  syncing: false,
  capabilities: { deepseek: false, seedream: false },
  preference: '',
  gapAnswers: {},
  ready: false,
  warning: '',
  storageWarning: '',
  history: [],
  favorites: [],
  busy: false,
  promptTryOn: false,
  error: '',
  draft: '',
}));
export const update = useStudio.setState;
const get = useStudio.getState;
const legacyKey = 'ootd.remote.v1.' + endpoint;
export const serverId = Array.from(endpoint, (c) =>
  c.charCodeAt(0).toString(16).padStart(4, '0'),
).join('');
let accountId = '';
let epoch = 0;

export async function refreshWardrobe() {
  if (!accountId || get().syncing) return;
  const version = epoch;
  update({ syncing: true });
  try {
    const [rows, capabilities] = await Promise.all([remote.list(), remote.capabilities()]);
    if (epoch !== version) return;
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
    if (epoch === version)
      update({ warning: e instanceof ApiError ? e.message : '同步失败，请检查本机存储后重试。' });
  } finally {
    if (epoch === version) update({ syncing: false });
  }
}
let pointer = '';
let libraryId = '';
let previous: Snapshot | undefined;
let writes = Promise.resolve();

export async function unloadWardrobe() {
  epoch++;
  generation++;
  await writes;
  accountId = '';
  previous = undefined;
  libraryId = '';
  update(useStudio.getInitialState(), true);
}

export async function loadWardrobe(id: string) {
  await unloadWardrobe();
  accountId = id;
  const version = epoch;
  pointer = legacyKey + '.account.' + id + '.library.v2';
  try {
    const saved = await AsyncStorage.getItem(pointer);
    const snapshot = saved ? await readLibrary(saved) : undefined;
    if (epoch !== version) return;
    if (saved && !snapshot) throw Error('Missing library');
    if (snapshot) {
      const data = unpack(snapshot);
      previous = snapshot;
      update({ ...data, main: data.session?.query.main });
    }
    libraryId = saved || localId();
  } catch {
    if (epoch === version)
      update({ storageWarning: '读取本机记录失败，已暂停保存以保护原数据。请重新打开应用。' });
  }
  if (epoch !== version) return;
  await refreshWardrobe();
  if (epoch === version) update({ ready: true });
}

// Copy the old media into a new account library. Keep the legacy snapshot intact.
export async function importLegacy(claim: (legacy: string) => Promise<void>) {
  const version = epoch;
  const key = 'ootd.guest.' + serverId;
  const token =
    Platform.OS === 'web' ? await AsyncStorage.getItem(key) : await SecureStore.getItemAsync(key);
  if (!token) throw Error('此设备上没有找到旧版凭证，请在原设备和原浏览器中操作。');
  if (!libraryId || get().syncing || get().busy) throw Error('请等待数据加载完成。');
  const id = await AsyncStorage.getItem(legacyKey + '.library.v2');
  const snapshot = id ? await readLibrary(id) : undefined;
  if (id && !snapshot) throw Error('旧记录读取失败，未覆盖现有数据。');
  const data = snapshot ? unpack(snapshot) : undefined;
  if (epoch !== version) return;
  await claim(token);
  if (epoch !== version) return;
  if (data) {
    const state = get();
    const merge = (a: Session[], b: Session[]) => [
      ...a,
      ...b.filter((x) => !a.some((y) => y.id === x.id && y.index === x.index)),
    ];
    const current = state.session ?? data.session;
    update({
      owned: [...state.owned, ...data.owned.filter((x) => !state.owned.some((y) => y.id === x.id))],
      history: merge(state.history, data.history),
      favorites: merge(state.favorites, data.favorites),
      profile: state.profile ?? data.profile,
      profileRevision: state.profile ? state.profileRevision : data.profileRevision,
      preference: state.preference || data.preference,
      gapAnswers: { ...data.gapAnswers, ...state.gapAnswers },
      session: current,
      main: current?.query.main,
    });
    await persist();
    if (get().storageWarning) throw Error(get().storageWarning);
  }
  if (epoch === version) await refreshWardrobe();
}

function persist() {
  if (!libraryId) return writes;
  writes = writes
    .then(async () => {
      const next = pack(get(), previous);
      if (next.json === previous?.json) {
        if (get().storageWarning) update({ storageWarning: '' });
        return;
      }
      await writeLibrary(libraryId, next, previous);
      if (!previous) {
        try {
          await AsyncStorage.setItem(pointer, libraryId);
        } catch (error) {
          libraryId = localId();
          throw error;
        }
        previous = next;
      }
      previous = next;
      update({ storageWarning: '' });
    })
    .catch(() =>
      update({ storageWarning: '本机保存失败。请检查可用空间，或关闭其他标签页后重试。' }),
    );
  return writes;
}

useStudio.subscribe((state, before) => {
  if (
    state.ready &&
    (state.session !== before.session ||
      state.history !== before.history ||
      state.favorites !== before.favorites)
  )
    void persist();
});

export async function saveProfile(profile?: Profile) {
  const old = get();
  if (describeProfile(profile) !== describeProfile(old.profile))
    update({ profile, profileRevision: profile ? localId() : undefined });
  await persist();
  return !get().storageWarning;
}

export function save(changes: Partial<Pick<Library, 'owned' | 'preference' | 'gapAnswers'>>) {
  const next = { ...get(), ...changes };
  const { owned } = next;
  const gapAnswers = { ...next.gapAnswers };
  if (changes.owned) {
    // A real entry supersedes the earlier self-report, even if it is later removed.
    for (const { category } of owned) if (category !== 'outerwear') delete gapAnswers[category];
  }
  update({ ...changes, gapAnswers, ...(changes.owned && { warning: '' }) });
  return persist();
}
export async function changeGarment(action: 'create' | 'edit' | 'remove', item: Item) {
  const version = epoch;
  if (get().syncing) throw new ApiError('正在同步衣橱，请稍后再试。');
  update({ syncing: true });
  try {
    if (action === 'remove') await remote.remove(item.id);
    else await remote[action](item);
    if (epoch !== version) return;
    const owned = get().owned;
    if (action === 'create') await save({ owned: [item, ...owned] });
    else if (action === 'remove') await save({ owned: owned.filter((x) => x.id !== item.id) });
    else await save({ owned: owned.map((x) => (x.id === item.id ? item : x)) });
    if (action !== 'create' && get().main?.id === item.id)
      selectMain(action === 'edit' ? item : undefined);
  } finally {
    if (epoch === version) update({ syncing: false });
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
export function clearCollection(kind: 'favorites' | 'history') {
  if (kind === 'history') {
    selectMain();
    update({ history: [] });
  } else update({ favorites: [] });
  return writes;
}
export function rememberEdit(session: Session) {
  const { favorites, history } = get();
  const rendered = session.looks[session.index]?.rendered;
  const recent = history.filter((s) => s.id !== session.id);
  // Keep the source in reach when recreating the oldest of 15 saved outfits.
  if (session.originalLook && recent.length === history.length) {
    const source = recent.findIndex((s) => s.id === session.originalLook?.sessionId);
    if (source > 0) recent.unshift(...recent.splice(source, 1));
  }
  update({
    session,
    favorites: rendered
      ? favorites.map((f) => (f.id === session.id && keyFor(f) === keyFor(session) ? session : f))
      : favorites,
    history: [session, ...recent].slice(0, 15),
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
    const { looks, reply, web } = await stylist.recommend(query, deepseek, session);
    if (ticket !== generation) return;
    const id = session?.id ?? String(Date.now());
    if (reply) {
      const thread = session ?? {
        id,
        query: { ...query, text: '', main: query.inferredMain ? undefined : query.main },
        looks: [],
        index: 0,
      };
      record(appendTurn(thread, query.text, deepseek, reply, web));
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
        undefined,
        web,
      ),
    );
    // The prompt is transient. History, favorites and paging must never reopen it.
    if (query.main?.uri && get().capabilities.seedream) update({ promptTryOn: true });
  } catch (e) {
    if (ticket === generation)
      update({ error: e instanceof Error ? e.message : '请稍后重试。', busy: false, draft });
  }
}
