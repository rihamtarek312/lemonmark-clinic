import { NextRequest, NextResponse } from 'next/server';

const LOCALES = ['ar', 'en'];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (LOCALES.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`))) return;
  const preferred = req.headers.get('accept-language')?.toLowerCase().startsWith('en') ? 'en' : 'ar';
  return NextResponse.redirect(new URL(`/${preferred}${pathname === '/' ? '/reception' : pathname}`, req.url));
}

export const config = { matcher: ['/((?!api|_next|favicon.ico|.*\\..*).*)'] };
