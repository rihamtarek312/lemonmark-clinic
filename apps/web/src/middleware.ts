import { NextRequest, NextResponse } from 'next/server';
import { SITES } from '@/content/sites';

const LOCALES = ['ar', 'en'];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (LOCALES.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`))) return;
  const preferred = req.headers.get('accept-language')?.toLowerCase().startsWith('en') ? 'en' : 'ar';
  // On a clinic's own domain the home page is booking (same as the patient app); the doctor's profile is one tap away. Staff sign in at /ar/login.
  // Aesthetic-clinic sites open on their home page (which carries a booking bar).
  const slug = process.env.NEXT_PUBLIC_DEFAULT_CLINIC_SLUG;
  const home = slug ? (SITES[slug]?.layout === 'aesthetic' ? `/clinic/${slug}` : `/book/${slug}`) : '/reception';
  return NextResponse.redirect(new URL(`/${preferred}${pathname === '/' ? home : pathname}`, req.url));
}

export const config = { matcher: ['/((?!api|_next|favicon.ico|.*\\..*).*)'] };
