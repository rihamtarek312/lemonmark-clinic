'use client';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

type Kind = 'staff' | 'patient';

/** In-memory access tokens (never persisted). Refreshed through the httpOnly-cookie BFF. */
const tokens: Record<Kind, string | null> = { staff: null, patient: null };
const inflight: Partial<Record<Kind, Promise<string | null>>> = {};

export const setAccessToken = (k: Kind, t: string | null) => {
  tokens[k] = t;
};
export const getAccessToken = (k: Kind) => tokens[k];

export async function refreshAccess(kind: Kind): Promise<string | null> {
  inflight[kind] ??= (async () => {
    try {
      const r = await fetch(`/api/session/${kind}/refresh`, { method: 'POST' });
      if (!r.ok) return null;
      const d = await r.json();
      tokens[kind] = d.accessToken;
      return d.accessToken as string;
    } finally {
      setTimeout(() => delete inflight[kind], 0);
    }
  })();
  return inflight[kind]!;
}

export interface RequestOpts {
  method?: string;
  body?: unknown;
  query?: Record<string, string | undefined>;
  tenantId?: string | null;
  kind?: Kind | null; // null = public
}

export async function apiFetch<T>(path: string, opts: RequestOpts = {}): Promise<T> {
  const kind = opts.kind === undefined ? 'staff' : opts.kind;
  const qs = opts.query ? '?' + new URLSearchParams(Object.entries(opts.query).filter(([, v]) => v !== undefined) as [string, string][]).toString() : '';
  const doFetch = async (token: string | null) =>
    fetch(`${API_URL}/v1${path}${qs}`, {
      method: opts.method ?? 'GET',
      headers: {
        ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(opts.tenantId ? { 'x-tenant-id': opts.tenantId } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
    });

  let token = kind ? tokens[kind] ?? (await refreshAccess(kind)) : null;
  let res = await doFetch(token);
  if (res.status === 401 && kind) {
    token = await refreshAccess(kind);
    if (token) res = await doFetch(token);
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error?.code ?? 'ERROR', data?.error?.message ?? res.statusText);
  return data as T;
}

/** Authenticated file download (e.g. Excel exports). The token never appears in a URL. */
export async function downloadFile(path: string, opts: { query?: Record<string, string | undefined>; tenantId: string; filename: string }) {
  const qs = opts.query ? '?' + new URLSearchParams(Object.entries(opts.query).filter(([, v]) => v !== undefined) as [string, string][]).toString() : '';
  const go = (token: string | null) => fetch(`${API_URL}/v1${path}${qs}`, { headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-tenant-id': opts.tenantId }, cache: 'no-store' });
  let res = await go(tokens.staff ?? (await refreshAccess('staff')));
  if (res.status === 401) res = await go(await refreshAccess('staff'));
  if (!res.ok) throw new ApiError(res.status, 'DOWNLOAD_FAILED', res.statusText);
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: opts.filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
