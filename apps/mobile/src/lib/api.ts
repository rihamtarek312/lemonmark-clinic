import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

export const API_URL: string = (Constants.expoConfig?.extra?.apiUrl as string) ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const REFRESH_KEY = 'lm.refresh';
let access: string | null = null;
let refreshing: Promise<string | null> | null = null;

/** Refresh token is kept only in the platform keychain/keystore (expo-secure-store). */
export async function saveSession(accessToken: string, refreshToken: string) {
  access = accessToken;
  await SecureStore.setItemAsync(REFRESH_KEY, refreshToken, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}

export async function clearSession() {
  const rt = await SecureStore.getItemAsync(REFRESH_KEY);
  access = null;
  await SecureStore.deleteItemAsync(REFRESH_KEY);
  if (rt) fetch(`${API_URL}/v1/auth/logout`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: rt }) }).catch(() => undefined);
}

export async function hasSession() {
  return !!(access ?? (await SecureStore.getItemAsync(REFRESH_KEY)));
}

export function getAccess() {
  return access;
}

export async function refresh(): Promise<string | null> {
  refreshing ??= (async () => {
    try {
      const rt = await SecureStore.getItemAsync(REFRESH_KEY);
      if (!rt) return null;
      const r = await fetch(`${API_URL}/v1/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: rt }) });
      if (!r.ok) {
        if (r.status === 401) await SecureStore.deleteItemAsync(REFRESH_KEY);
        return null;
      }
      const d = await r.json();
      await saveSession(d.accessToken, d.refreshToken);
      return d.accessToken as string;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown; tenantId?: string | null; auth?: boolean; query?: Record<string, string> } = {}): Promise<T> {
  const useAuth = opts.auth ?? true;
  const qs = opts.query ? `?${new URLSearchParams(opts.query).toString()}` : '';
  const go = (token: string | null) =>
    fetch(`${API_URL}/v1${path}${qs}`, {
      method: opts.method ?? 'GET',
      headers: {
        ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(opts.tenantId ? { 'x-tenant-id': opts.tenantId } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  let token = useAuth ? access ?? (await refresh()) : null;
  let res = await go(token);
  if (res.status === 401 && useAuth) {
    token = await refresh();
    if (token) res = await go(token);
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error?.code ?? 'ERROR', data?.error?.message ?? 'Request failed');
  return data as T;
}
