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
  owned: remote ? [] : samples,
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
const storageKey = endpoint ? 'ootd.remote.v1.' + endpoint : 'ootd.mobile.v1';
// Use distinct credentials for each server. Never store the photo cache in SecureStore.
const guestKey =
  'ootd.guest.' +
  Array.from(endpoint ?? '', (c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
const web = Platform.OS === 'web';
const credential = () =>
  web ? AsyncStorage.getItem(guestKey) : SecureStore.getItemAsync(guestKey);
async function connect() {
  if (!remote || !endpoint) return;
  const existing = await credential();
  const token = await remote.connect(existing);
  if (!existing) {
    if (web) await AsyncStorage.setItem(guestKey, token);
    else await SecureStore.setItemAsync(guestKey, token);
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
const pointer = storageKey + '.library.v2';
let libraryId = '';
let previous: Snapshot | undefined;
let writes = Promise.resolve();
let loading: Promise<void> | undefined;

export function loadWardrobe() {
  return (loading ??= load());
}

async function load() {
  try {
    const existing = !remote || !!(await credential());
    const id = existing ? await AsyncStorage.getItem(pointer) : null;
    if (id) {
      previous = await readLibrary(id);
      if (!previous) throw Error('Missing library');
      const data = unpack(previous);
      update({ ...data, main: data.session?.query.main });
    } else {
      const legacy = existing ? await AsyncStorage.getItem(storageKey) : null;
      if (legacy) {
        const { owned, preference, gapAnswers = {} } = JSON.parse(legacy) as Library;
        if (!Array.isArray(owned)) throw Error();
        update({ owned, preference, gapAnswers });
      }
    }
    libraryId = id || localId();
    if (!id && existing) await persist();
  } catch {
    update({ storageWarning: '读取本机记录失败，已暂停保存以保护原数据。请重新打开应用。' });
  } finally {
    await refreshWardrobe();
    update({ ready: true });
  }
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
        await AsyncStorage.removeItem(storageKey);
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
