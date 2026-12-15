import { NextRequest, NextResponse } from 'next/server';

const LOCALES = ['ar', 'en'];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (LOCALES.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`))) return;
  const preferred = req.headers.get('accept-language')?.toLowerCase().startsWith('en') ? 'en' : 'ar';
  // On a clinic's own domain the home page is the clinic's site (or its booking page); staff sign in at /ar/login.
  const home = process.env.NEXT_PUBLIC_DEFAULT_CLINIC_SLUG ? `/clinic/${process.env.NEXT_PUBLIC_DEFAULT_CLINIC_SLUG}` : '/reception';
  return NextResponse.redirect(new URL(`/${preferred}${pathname === '/' ? home : pathname}`, req.url));
}

export const config = { matcher: ['/((?!api|_next|favicon.ico|.*\\..*).*)'] };
