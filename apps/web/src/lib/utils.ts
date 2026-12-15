import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { BilingualText, Locale } from '@lm/shared';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export const pick = (t: BilingualText | null | undefined, l: Locale) => (t ? (l === 'ar' ? t.ar || t.en : t.en || t.ar) : '');

export const CLINIC_TZ = 'Africa/Cairo';

const localeTag = (l: Locale) => (l === 'ar' ? 'ar-EG' : 'en-GB');

export const fmtTime = (iso: string, l: Locale, tz = CLINIC_TZ) =>
  new Intl.DateTimeFormat(localeTag(l), { hour: '2-digit', minute: '2-digit', timeZone: tz, hour12: l === 'ar' }).format(new Date(iso));

export const fmtDate = (isoDate: string, l: Locale, opts: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) =>
  new Intl.DateTimeFormat(localeTag(l), { ...opts, timeZone: 'UTC' }).format(new Date(`${isoDate}T00:00:00Z`));

export const fmtNumber = (n: number | string, l: Locale) => new Intl.NumberFormat(localeTag(l)).format(Number(n));

export const fmtMoney = (amount: string | number, l: Locale) =>
  new Intl.NumberFormat(localeTag(l), { style: 'currency', currency: 'EGP', maximumFractionDigits: 0 }).format(Number(amount));

/** Today in the clinic's timezone as YYYY-MM-DD. */
export const todayIn = (tz = CLINIC_TZ) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());

export const addDays = (isoDate: string, n: number) => {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Minutes east of UTC for a timezone at a given instant. */
function tzOffsetMinutes(tz: string, at: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** "YYYY-MM-DDTHH:mm" entered as clinic-local time → ISO instant, regardless of the browser's timezone (DST-safe). */
export function clinicLocalToIso(local: string, tz = CLINIC_TZ) {
  const [d, t] = local.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [hh, mm] = t.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, day, hh, mm);
  const first = guess - tzOffsetMinutes(tz, new Date(guess)) * 60000;
  return new Date(guess - tzOffsetMinutes(tz, new Date(first)) * 60000).toISOString();
}

export const ageOf = (dob: string | null | undefined) => {
  if (!dob) return null;
  const d = new Date(dob);
  const n = new Date();
  return n.getFullYear() - d.getFullYear() - (n < new Date(n.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0);
};
