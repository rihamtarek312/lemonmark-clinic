import { NextRequest, NextResponse } from 'next/server';

/**
 * Backend-for-frontend session endpoints. The refresh token lives only in an httpOnly,
 * SameSite=Strict cookie scoped to /api/session; the short-lived access token is returned to the
 * page and kept in memory, so script-readable storage never holds a long-lived credential.
 *
 *   POST /api/session/staff/login     { email, password, totp? }
 *   POST /api/session/staff/mfa-enable { setupToken, code }
 *   POST /api/session/patient/verify  { phone, code }
 *   POST /api/session/{kind}/refresh
 *   POST /api/session/{kind}/logout
 */
const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const KINDS = ['staff', 'patient'] as const;
type Kind = (typeof KINDS)[number];
const cookieName = (k: Kind) => `lm_rt_${k}`;

function withCookie(res: NextResponse, kind: Kind, token: string | null) {
  res.cookies.set(cookieName(kind), token ?? '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/session',
    maxAge: token ? 60 * 60 * 24 * 30 : 0,
  });
  return res;
}

async function backend(path: string, body: unknown) {
  return fetch(`${API}/v1${path}`, {
    method: 'POST',
    // Client IP is intentionally not forwarded: the API trusts one proxy hop only. OTP verification
    // is limited per phone number, which does not depend on IP.
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ kind: string; op: string }> }) {
  const { kind: k, op } = await ctx.params;
  if (!KINDS.includes(k as Kind)) return NextResponse.json({ error: { code: 'NOT_FOUND' } }, { status: 404 });
  const kind = k as Kind;
  // Same-origin check for state-changing requests (defence in depth on top of SameSite=Strict).
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) return NextResponse.json({ error: { code: 'FORBIDDEN' } }, { status: 403 });

  const entry: Record<string, string> = { 'staff:login': '/auth/staff/login', 'staff:mfa-enable': '/auth/mfa/enable', 'patient:verify': '/auth/patient/otp/verify' };
  if (entry[`${kind}:${op}`]) {
    const r = await backend(entry[`${kind}:${op}`], await req.json());
    const data = await r.json();
    if (!r.ok) return NextResponse.json(data, { status: r.status });
    const { refreshToken, ...rest } = data;
    // MFA enrolment step: no session yet, so no cookie.
    if (!refreshToken) return NextResponse.json(rest);
    return withCookie(NextResponse.json(rest), kind, refreshToken);
  }

  const current = req.cookies.get(cookieName(kind))?.value;
  if (op === 'refresh') {
    if (!current) return NextResponse.json({ error: { code: 'UNAUTHORIZED' } }, { status: 401 });
    const r = await backend('/auth/refresh', { refreshToken: current });
    const data = await r.json();
    if (!r.ok) return withCookie(NextResponse.json(data, { status: r.status }), kind, null);
    const { refreshToken, ...rest } = data;
    return withCookie(NextResponse.json(rest), kind, refreshToken);
  }
  if (op === 'logout') {
    if (current) await backend('/auth/logout', { refreshToken: current }).catch(() => undefined);
    return withCookie(NextResponse.json({ ok: true }), kind, null);
  }
  return NextResponse.json({ error: { code: 'NOT_FOUND' } }, { status: 404 });
}
