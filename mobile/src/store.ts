import { create } from 'zustand';
import { appendTurn } from './conversation';
import { localId, pack, unpack, type Library, type Snapshot } from './archive';
import { readLibrary, writeLibrary } from './libraryStorage';
import { describeProfile, type Profile } from './profile';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { type Item, type Query, type Session } from './domain';
import { equal, mergeLibrary, mediaRefs, normalize, type TrashItem } from './sync';
import { referencePhoto } from './references';
import {
  endpoint,
  remote,
  stylist,
  ApiError,
  NetworkError,
  SyncConflict,
  type Capabilities,
} from './service';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

type State = Library & {
  autoIdentify: boolean;
  ready: boolean;
  trash: TrashItem[];
  offline: boolean;
  cloudStatus: string;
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
  trash: [],
  offline: false,
  cloudStatus: '等待同步',
  syncing: false,
  capabilities: { deepseek: false, seedream: false },
  preference: '',
  gapAnswers: {},
  autoIdentify: false,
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

let base: Library | undefined;
let syncingCloud: Promise<void> | undefined;
let queued = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function scheduleSync() {
  update({ cloudStatus: '等待同步' });
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), 150);
}
export function syncNow() {
  if (!accountId || !libraryId) return Promise.resolve();
  if (syncingCloud) {
    queued = true;
    return syncingCloud;
  }
  const version = epoch;
  syncingCloud = (async () => {
    let attempts = 0;
    do {
      if (++attempts > 5) {
        update({ cloudStatus: '未同步', warning: '其他设备正在更新，稍后将自动重试。' });
        break;
      }
      queued = false;
      try {
        await reconcile(version);
      } catch (e) {
        if (version !== epoch) return;
        if (e instanceof NetworkError) update({ offline: true });
        update({
          cloudStatus: '未同步',
          warning: e instanceof Error ? e.message : '同步失败，请稍后重试。',
        });
        break;
      }
    } while (queued && epoch === version);
  })().finally(() => {
    if (epoch === version) syncingCloud = undefined;
  });
  return syncingCloud;
}

async function reconcile(version: number) {
  await writes;
  if (version !== epoch) return;
  if (get().storageWarning) throw Error(get().storageWarning);
  const writesAtStart = writes;
  const local = previous;
  update({ cloudStatus: '同步中' });
  let server = await remote.library();
  if (version !== epoch) return;
  const localDoc: Library | undefined = local ? JSON.parse(local.json) : undefined;
  const merged = mergeLibrary(base, localDoc, server.document);
  if (!equal(merged, server.document)) {
    const existing = mediaRefs(server.document);
    for (const [id, render] of mediaRefs(merged)) {
      if (existing.has(id)) continue;
      const uri = local?.media.get(id);
      if (!uri) throw Error('本机图片读取失败，请重新打开应用。');
      const image = uri.startsWith('data:')
        ? uri
        : await referencePhoto({ id, name: '照片', category: 'top', uri }, render ? 2560 : 1440);
      if (version !== epoch) return;
      if (!image) throw Error('照片无法读取。');
      await remote.upload(id, image, render);
    }
    if (version !== epoch) return;
    try {
      server = await remote.sync({ ...server, document: merged });
    } catch (e) {
      if (e instanceof SyncConflict) {
        queued = true;
        return;
      }
      throw e;
    }
  }
  if (version !== epoch) return;
  const data = server.document;
  const media = new Map<string, string>();
  for (const id of mediaRefs(data).keys()) {
    if (version !== epoch) return;
    const image = local?.media.get(id) ?? (await remote.download(id)).image;
    media.set(id, image);
  }
  if (version !== epoch) return;
  // Serialize cache updates with user edits. If a change arrived in flight, merge again.
  if (local !== previous || writesAtStart !== writes) {
    queued = true;
    return;
  }
  if (!equal(localDoc, data)) {
    const next = { json: JSON.stringify(data), media };
    const restored = unpack(next);
    const sameSession = equal(localDoc?.session, data.session);
    applying = true;
    update({
      ...restored,
      profile: restored.profile,
      profileRevision: restored.profileRevision,
      session: sameSession ? get().session : restored.session,
      main: sameSession ? get().main : restored.session?.query.main,
    });
    applying = false;
    await persist(next);
  }
  if (version !== epoch) return;
  if (get().storageWarning) throw Error(get().storageWarning);
  base = data;
  await AsyncStorage.setItem(pointer + '.base', JSON.stringify(data));
  if (version === epoch)
    update({ trash: server.trash, cloudStatus: '已同步', offline: false, warning: '' });
}

export async function restoreTrash(id: string) {
  const version = epoch;
  await syncNow();
  if (version !== epoch || get().cloudStatus !== '已同步') throw Error('请先完成同步。');
  await remote.restore(id);
  if (version === epoch) await syncNow();
}

export async function refreshWardrobe() {
  if (!accountId || get().syncing) return;
  const version = epoch;
  update({ syncing: true });
  try {
    const capabilities = await remote.capabilities();
    if (version !== epoch) return;
    update({ capabilities, offline: false });
    await syncNow();
  } catch (e) {
    if (version === epoch)
      update({
        offline: e instanceof NetworkError,
        warning: e instanceof Error ? e.message : '同步失败。',
      });
  } finally {
    if (version === epoch) update({ syncing: false });
  }
}
let pointer = '';
let libraryId = '';
let previous: Snapshot | undefined;
let writes = Promise.resolve();

export async function unloadWardrobe() {
  epoch++;
  generation++;
  clearTimeout(timer);
  syncingCloud = undefined;
  base = undefined;
  await writes;
  accountId = '';
  previous = undefined;
  libraryId = '';
  update(useStudio.getInitialState(), true);
}

// Local consent is scoped to this account and backend, never part of the synced library.
export async function setAutoIdentify(enabled: boolean) {
  if (!accountId) return;
  const key = pointer + '.autoIdentify.v1';
  const version = epoch;
  update({ autoIdentify: enabled });
  try {
    await AsyncStorage.setItem(key, enabled ? 'on' : 'off');
  } catch {
    if (version === epoch)
      update({ autoIdentify: false, warning: '无法保存识别设置，下次打开应用时请核对。' });
  }
}

export async function loadWardrobe(id: string, offline = false) {
  await unloadWardrobe();
  accountId = id;
  const version = epoch;
  pointer = legacyKey + '.account.' + id + '.library.v2';
  const permission = await AsyncStorage.getItem(pointer + '.autoIdentify.v1').catch(() => null);
  if (version !== epoch) return;
  update({ autoIdentify: permission === 'on' });
  try {
    const savedBase = await AsyncStorage.getItem(pointer + '.base');
    if (version !== epoch) return;
    base = savedBase ? JSON.parse(savedBase) : undefined;
    const saved = await AsyncStorage.getItem(pointer);
    const snapshot = saved ? await readLibrary(saved) : undefined;
    if (epoch !== version) return;
    if (saved && !snapshot) throw Error('Missing library');
    if (snapshot) {
      const data = unpack(snapshot);
      previous = snapshot;
      update({
        ...data,
        history: data.history.slice(0, 50).map(normalize),
        favorites: data.favorites.map(normalize),
        session: data.session ? normalize(data.session) : undefined,
        main: data.session?.query.main,
      });
    }
    libraryId = saved || localId();
  } catch {
    if (epoch === version)
      update({ storageWarning: '读取本机记录失败，已暂停保存以保护原数据。请重新打开应用。' });
  }
  if (epoch !== version) return;
  if (offline) {
    update({ ready: true, offline: true });
    return;
  }
  if (previous) {
    update({ ready: true });
    // Persist retention changes to an older device index before starting the merge.
    await persist();
    if (epoch === version) void refreshWardrobe();
    return;
  }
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
    const selected = state.session ?? data.session;
    const current = selected ? normalize(selected) : undefined;
    update({
      owned: [...state.owned, ...data.owned.filter((x) => !state.owned.some((y) => y.id === x.id))],
      history: merge(state.history, data.history).slice(0, 50).map(normalize),
      favorites: merge(state.favorites, data.favorites).map(normalize),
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

let applying = false;
function persist(incoming?: Snapshot) {
  if (!libraryId) return writes;
  writes = writes
    .then(async () => {
      const next = incoming ?? pack(get(), previous);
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
      if (!incoming && !get().offline) scheduleSync();
      update({ storageWarning: '' });
    })
    .catch(() =>
      update({ storageWarning: '本机保存失败。请检查可用空间，或关闭其他标签页后重试。' }),
    );
  return writes;
}

useStudio.subscribe((state, before) => {
  if (
    !applying &&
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
// Capture the account lifetime before starting a series of asynchronous operations.
export function wardrobeGuard() {
  const version = epoch;
  return () => version === epoch && !!accountId;
}

export async function changeGarment(action: 'create' | 'edit' | 'remove', item: Item) {
  const version = epoch;
  if (get().syncing) throw new ApiError('正在同步衣橱，请稍后再试。');
  update({ syncing: true });
  try {
    if (action === 'remove') {
      await syncNow();
      if (epoch !== version || get().cloudStatus !== '已同步')
        throw new ApiError('请先完成同步后再移出。');
      await remote.remove(item.id);
    } else await remote[action](item);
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
  // Keep the source in reach when recreating the oldest of 50 saved outfits.
  if (session.originalLook && recent.length === history.length) {
    const source = recent.findIndex((s) => s.id === session.originalLook?.sessionId);
    if (source > 0) recent.unshift(...recent.splice(source, 1));
  }
  update({
    session,
    favorites: rendered
      ? favorites.map((f) => (f.id === session.id && keyFor(f) === keyFor(session) ? session : f))
      : favorites,
    history: [session, ...recent].slice(0, 50),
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
          ? '衣橱中未找到符合条件的组合。请补录所需衣物、调整品类限制，或选择生成穿搭。'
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
