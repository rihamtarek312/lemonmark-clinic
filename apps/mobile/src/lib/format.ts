import type { Locale } from '@lm/shared';

const tag = (l: Locale) => (l === 'ar' ? 'ar-EG' : 'en-GB');
export const TZ = 'Africa/Cairo';

export const fmtTime = (iso: string, l: Locale) =>
  new Intl.DateTimeFormat(tag(l), { hour: '2-digit', minute: '2-digit', timeZone: TZ, hour12: l === 'ar' }).format(new Date(iso));
export const fmtDate = (isoDate: string, l: Locale, o: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) =>
  new Intl.DateTimeFormat(tag(l), { ...o, timeZone: 'UTC' }).format(new Date(`${isoDate}T00:00:00Z`));
export const fmtNum = (n: number | string, l: Locale) => new Intl.NumberFormat(tag(l)).format(Number(n));
export const fmtMoney = (n: number | string, l: Locale) => new Intl.NumberFormat(tag(l), { style: 'currency', currency: 'EGP', maximumFractionDigits: 0 }).format(Number(n));
export const todayIn = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
export const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
