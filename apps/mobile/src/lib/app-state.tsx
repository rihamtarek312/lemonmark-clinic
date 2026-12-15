import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DevSettings, I18nManager } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';
import { getLocales } from 'expo-localization';
import { dirOf, getDictionary, type BilingualText, type Dictionary, type Locale } from '@lm/shared';
import { api, clearSession, hasSession } from './api';

export interface ClinicRef {
  tenantId: string;
  slug: string;
  name: BilingualText;
  brandPrimary?: string;
  patient?: { id: string; fullName: string; mrn: string };
}

interface AppState {
  ready: boolean;
  locale: Locale;
  t: Dictionary;
  rtl: boolean;
  signedIn: boolean;
  clinic: ClinicRef | null;
  pendingClinicCode: string | null;
  setPendingClinicCode: (c: string | null) => void;
  setClinic: (c: ClinicRef | null) => Promise<void>;
  setSignedIn: (v: boolean) => void;
  setLocale: (l: Locale) => Promise<void>;
  signOut: () => Promise<void>;
  pick: (t: BilingualText | null | undefined) => string;
}

const Ctx = createContext<AppState | null>(null);
const CLINIC_KEY = 'lm.clinic';
const LOCALE_KEY = 'lm.locale';

async function applyDirection(locale: Locale) {
  const rtl = dirOf(locale) === 'rtl';
  if (I18nManager.isRTL !== rtl) {
    I18nManager.allowRTL(rtl);
    I18nManager.forceRTL(rtl);
    // Layout direction only changes after a reload.
    await Updates.reloadAsync().catch(() => DevSettings.reload());
  }
}

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [locale, setLocaleState] = useState<Locale>('ar');
  const [signedIn, setSignedIn] = useState(false);
  const [clinic, setClinicState] = useState<ClinicRef | null>(null);
  const [pendingClinicCode, setPendingClinicCode] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const saved = (await SecureStore.getItemAsync(LOCALE_KEY)) as Locale | null;
      const device = getLocales()[0]?.languageCode === 'en' ? 'en' : 'ar';
      const l = saved ?? device;
      setLocaleState(l);
      const c = await SecureStore.getItemAsync(CLINIC_KEY);
      if (c) setClinicState(JSON.parse(c));
      setSignedIn(await hasSession());
      setReady(true);
      await applyDirection(l);
    })();
  }, []);

  const setClinic = useCallback(async (c: ClinicRef | null) => {
    setClinicState(c);
    if (c) await SecureStore.setItemAsync(CLINIC_KEY, JSON.stringify(c));
    else await SecureStore.deleteItemAsync(CLINIC_KEY);
  }, []);

  const setLocale = useCallback(async (l: Locale) => {
    await SecureStore.setItemAsync(LOCALE_KEY, l);
    setLocaleState(l);
    if (signedIn) api('/me/preferences', { method: 'PATCH', body: { preferredLocale: l } }).catch(() => undefined);
    await applyDirection(l);
  }, [signedIn]);

  const signOut = useCallback(async () => {
    await clearSession();
    await setClinic(null);
    setSignedIn(false);
  }, [setClinic]);

  const value = useMemo<AppState>(() => ({
    ready, locale, t: getDictionary(locale), rtl: dirOf(locale) === 'rtl', signedIn, clinic, pendingClinicCode,
    setPendingClinicCode, setClinic, setSignedIn, setLocale, signOut,
    pick: (x) => (x ? (locale === 'ar' ? x.ar || x.en : x.en || x.ar) : ''),
  }), [ready, locale, signedIn, clinic, pendingClinicCode, setClinic, setLocale, signOut]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside provider');
  return v;
}
