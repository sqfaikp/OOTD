import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { ApiError, endpoint, remote } from './service';
import { importLegacy, loadWardrobe, serverId, unloadWardrobe } from './store';

export type Account = {
  id: string;
  phone: string;
  nickname: string;
  avatar: string | null;
  canImport: boolean;
};
type Session = { access: string; refresh?: string; account: Account };
type Purpose = 'login' | 'reset';
export type Verified = { ticket: string; action: 'register' | 'reset' };
type AuthState = { loading: boolean; account?: Account; welcome: boolean; error: string };
export const useAuth = create<AuthState>(() => ({ loading: true, welcome: false, error: '' }));
const set = useAuth.setState;
const web = Platform.OS === 'web';
const key = 'ootd.device.' + serverId;
let active: Session | undefined;
let generation = 0;
let pending: Promise<void> | undefined;
let initial: Promise<void> | undefined;

class Expired extends ApiError {}
async function request<T>(path: string, body: unknown, access?: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(endpoint + '/v1/auth/' + path, {
      method: path === 'account' ? 'PUT' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-OOTD-Client': web ? 'web' : 'native',
        ...(access ? { Authorization: 'Bearer ' + access } : {}),
      },
      credentials: web ? 'include' : 'omit',
      signal: controller.signal,
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (response.status === 401) throw new Expired('登录已失效，请重新登录。');
    if (!response.ok || !data)
      throw new ApiError(
        typeof data?.detail === 'string' ? data.detail : '账号服务不可用，请稍后重试。',
      );
    return data;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError('无法连接账号服务，请检查网络或启动 OOTD 后端。');
  } finally {
    clearTimeout(timer);
  }
}

// Browsers keep only the account id in local storage. The refresh credential is HttpOnly.
async function saveDevice(session?: Session) {
  if (web) {
    if (session) localStorage.setItem(key, session.account.id);
    else localStorage.removeItem(key);
  } else if (session?.refresh) await SecureStore.setItemAsync(key, session.refresh);
  else await SecureStore.deleteItemAsync(key);
}

async function clear(message = '') {
  generation++;
  active = undefined;
  remote.setAuthorization(authorize);
  pending = undefined;
  set({ loading: true, account: undefined, welcome: false, error: message });
  try {
    await saveDevice();
  } finally {
    await unloadWardrobe();
    set({ loading: false });
  }
}

async function enter(session: Session, welcome = false) {
  const ticket = ++generation;
  await saveDevice(session);
  active = session;
  remote.setAuthorization(authorize);
  set({ loading: true, error: '' });
  await loadWardrobe(session.account.id);
  if (ticket === generation) set({ account: session.account, loading: false, welcome });
}

export function restore() {
  return (initial ??= (async () => {
    try {
      const stored = web ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
      if (!stored) return set({ loading: false });
      const session = await request<Session>('refresh', web ? {} : { refresh: stored });
      if (web && session.account.id !== stored) throw new Expired('请重新登录。');
      await enter(session);
    } catch (e) {
      if (e instanceof Expired) return clear();
      set({ loading: false, error: '无法恢复登录，请检查网络并重试。' });
    }
  })());
}

async function renew() {
  const session = active;
  if (!session) return;
  const ticket = generation;
  try {
    const fresh = await request<Session>('refresh', { refresh: session.refresh });
    if (ticket !== generation) return;
    if (fresh.account.id !== session.account.id) throw new Expired('账号已切换，请重新登录。');
    active = fresh;
    set({ account: fresh.account });
  } catch (e) {
    if (ticket === generation && e instanceof Expired) await clear(e.message);
    throw e;
  }
}

async function authorize(retry = false, previous?: string) {
  const ticket = generation;
  if (retry && active?.access === previous) {
    await (pending ??= renew().finally(() => {
      pending = undefined;
    }));
  }
  if (ticket !== generation || !active) throw new ApiError('请先登录。');
  return active.access;
}
remote.setAuthorization(authorize);

export function checkDevice() {
  if (active)
    void authorize(true, active.access).catch(() => {
      /* Retry on the next protected request. */
    });
}

async function secured<T>(path: string, body: unknown) {
  const token = await authorize();
  const ticket = generation;
  try {
    return await request<T>(path, body, token);
  } catch (e) {
    if (!(e instanceof Expired) || ticket !== generation) throw e;
    return request<T>(path, body, await authorize(true, token));
  }
}

export const sendCode = (phone: string, purpose: Purpose) =>
  request<{ mockCode?: string; retryAfter: number }>('code', { phone, purpose });

export async function verifyCode(
  phone: string,
  purpose: Purpose,
  code: string,
): Promise<Verified | undefined> {
  const result = await request<Session | Verified | { action: 'missing' }>('verify', {
    phone,
    purpose,
    code,
  });
  if ('access' in result) {
    await enter(result);
    return;
  }
  if (result.action === 'missing')
    throw new ApiError('此手机号还没有账号，请使用验证码登录并注册。');
  return result;
}

export async function finish(
  phone: string,
  verified: Verified,
  password: string,
  includeSamples: boolean,
) {
  const result = await request<Session>('complete', {
    phone,
    ...verified,
    password,
    includeSamples,
  });
  await enter(result, verified.action === 'register');
}
export async function login(phone: string, password: string) {
  await enter(await request<Session>('login', { phone, password }));
}
export async function logout() {
  await request('logout', { refresh: active?.refresh });
  await clear();
}
export async function changePassword(current: string, password: string) {
  const ticket = generation;
  const session = await secured<Session>('password', { current, password });
  if (ticket !== generation) return;
  await saveDevice(session);
  active = session;
  set({ account: session.account });
}
export async function editAccount(nickname: string, avatar: string | null) {
  const ticket = generation;
  const account = await secured<Account>('account', { nickname, avatar });
  if (ticket === generation && active) {
    active.account = account;
    set({ account });
  }
}
export const migrate = () =>
  importLegacy(async (legacy) => {
    await secured('import', { legacy });
  });
export const dismissWelcome = () => set({ welcome: false });
export function watchTabs() {
  if (!web) return;
  const changed = (event: StorageEvent) => {
    if (event.key === key && event.newValue !== active?.account.id) window.location.reload();
  };
  window.addEventListener('storage', changed);
  return () => window.removeEventListener('storage', changed);
}
