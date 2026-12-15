import { DateTime } from 'luxon';

/** Clinic-local helpers. All instants are stored as timestamptz (UTC); "serviceDate" is the local calendar date. */
export const localDate = (tz: string, at: Date = new Date()): string => DateTime.fromJSDate(at, { zone: tz }).toISODate()!;

export const atLocal = (tz: string, date: string, hhmm: string): DateTime =>
  DateTime.fromISO(`${date}T${hhmm}`, { zone: tz });

export const isoWeekday = (tz: string, date: string): number => DateTime.fromISO(date, { zone: tz }).weekday;

export const hhmm = (tz: string, d: Date): string => DateTime.fromJSDate(d, { zone: tz }).toFormat('HH:mm');

/** Prisma @db.Date values round-trip as UTC midnight. */
export const dateOnly = (date: string): Date => new Date(`${date}T00:00:00.000Z`);
export const fromDateOnly = (d: Date): string => d.toISOString().slice(0, 10);
