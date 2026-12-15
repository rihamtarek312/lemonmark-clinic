'use client';
import { createContext, useContext } from 'react';
import { dirOf, getDictionary, type Dictionary, type Locale } from '@lm/shared';

const Ctx = createContext<{ locale: Locale; t: Dictionary; dir: 'rtl' | 'ltr' }>({ locale: 'ar', t: getDictionary('ar'), dir: 'rtl' });

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <Ctx.Provider value={{ locale, t: getDictionary(locale), dir: dirOf(locale) }}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);

/** Same path in the other language. */
export const switchLocalePath = (pathname: string, to: Locale) => pathname.replace(/^\/(ar|en)(?=\/|$)/, `/${to}`);

/** Maps API error codes to friendly, translated messages. */
export function errorMessage(code: string, t: Dictionary): string {
  switch (code) {
    case 'SLOT_TAKEN':
    case 'SLOT_UNAVAILABLE':
      return t.booking.slotTaken;
    case 'INVALID_CREDENTIALS':
      return t.auth.invalid;
    case 'RATE_LIMITED':
    case 'OTP_COOLDOWN':
      return t.auth.tooMany;
    case 'ONLINE_PAYMENT_UNAVAILABLE':
      return t.booking.payOnlineUnavailable;
    case 'QUEUE_PAUSED':
      return t.queue.paused;
    default:
      return t.common.error;
  }
}
