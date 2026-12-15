import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import type { AppointmentView, PublicClinic, PublicDoctor, PublicService, Slot } from '@lm/shared';
import { Button, Empty, ErrorNote, Loading, Panel, Row, Screen, T, Title } from '../../src/ui/kit';
import { useApp } from '../../src/lib/app-state';
import { api, ApiError } from '../../src/lib/api';
import { useLoad } from '../../src/lib/use-load';
import { addDays, fmtDate, fmtMoney, fmtNum, fmtTime, todayIn } from '../../src/lib/format';
import { colors, radius, space } from '../../src/theme';

function Choice({ selected, onPress, title, sub, right }: { selected: boolean; onPress: () => void; title: string; sub?: string; right?: string }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected }} onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: space(4), borderRadius: radius.md, borderWidth: 1, borderColor: selected ? colors.primary : colors.line, backgroundColor: selected ? colors.soft : colors.surface }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T weight="medium">{title}</T>
        {sub ? <T size={13} color={colors.muted}>{sub}</T> : null}
      </View>
      {right ? <T size={14}>{right}</T> : null}
    </Pressable>
  );
}

export default function Book() {
  const { t, locale, clinic, pick } = useApp();
  const slug = clinic?.slug ?? '';
  const info = useLoad(async () => {
    const [c, d, s] = await Promise.all([
      api<PublicClinic>(`/public/clinics/${slug}`, { auth: false }),
      api<PublicDoctor[]>(`/public/clinics/${slug}/doctors`, { auth: false }),
      api<PublicService[]>(`/public/clinics/${slug}/services`, { auth: false }),
    ]);
    return { c, d, s };
  }, [slug]);
  const [step, setStep] = useState<'choose' | 'time' | 'review'>('choose');
  const [doctorId, setDoctorId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [date, setDate] = useState(todayIn());
  const [slot, setSlot] = useState<Slot | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const branchId = info.data?.c.branches[0]?.id ?? '';
  const doctors = info.data?.d ?? [];
  const d = doctorId || doctors[0]?.id || '';
  const doctor = doctors.find((x) => x.id === d);
  const services = (info.data?.s ?? []).filter((s) => doctor?.serviceIds.includes(s.id));
  const days = useMemo(() => {
    const wd = new Set((doctor?.workdays ?? []).filter((w) => w.branchId === branchId).map((w) => w.weekday));
    const iso = (x: string) => { const g = new Date(`${x}T12:00:00Z`).getUTCDay(); return g === 0 ? 7 : g; };
    return Array.from({ length: 30 }, (_, i) => addDays(todayIn(), i)).filter((x) => wd.has(iso(x))).slice(0, 12);
  }, [doctor, branchId]);
  useEffect(() => { if (days.length && !days.includes(date)) setDate(days[0]); }, [days, date]);
  const service = services.find((s) => s.id === serviceId);

  const slots = useLoad(
    () => (step === 'time' && service ? api<{ slots: Slot[] }>(`/public/clinics/${slug}/availability`, { auth: false, query: { branchId, doctorId: d, serviceId: service.id, date } }).then((r) => r.slots) : Promise.resolve(null)),
    [step, service?.id, date, d],
  );

  if (info.loading && !info.data) return <Screen><Loading /></Screen>;
  if (info.error) return <Screen><ErrorNote message={t.common.error} onRetry={info.reload} /></Screen>;

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => (step === 'choose' ? router.back() : setStep(step === 'review' ? 'time' : 'choose'))} hitSlop={12}>
        <T color={colors.muted}>{t.common.back}</T>
      </Pressable>
      <Title>{t.booking.title}</Title>

      {step === 'choose' && (
        <>
          <T weight="medium" size={13}>{t.booking.doctor}</T>
          {doctors.map((x) => <Choice key={x.id} selected={d === x.id} onPress={() => { setDoctorId(x.id); setServiceId(''); }} title={pick(x.name)} sub={pick(x.title)} />)}
          <T weight="medium" size={13}>{t.booking.service}</T>
          {services.map((s) => (
            <Choice key={s.id} selected={serviceId === s.id} onPress={() => setServiceId(s.id)} title={pick(s.name)}
              sub={`${fmtNum(s.durationMinutes, locale)} ${t.common.minutes}`} right={s.priceEgp !== null && Number(s.priceEgp) > 0 ? fmtMoney(s.priceEgp, locale) : undefined} />
          ))}
          <Button title={t.common.next} disabled={!service} onPress={() => setStep('time')} />
        </>
      )}

      {step === 'time' && (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }}>
            {days.map((x) => (
              <Pressable key={x} accessibilityRole="radio" accessibilityState={{ selected: x === date }} onPress={() => { setDate(x); setSlot(null); }}
                style={{ width: 64, paddingVertical: space(2), alignItems: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: x === date ? colors.primary : colors.line, backgroundColor: x === date ? colors.soft : colors.surface }}>
                <T size={11} color={colors.muted}>{fmtDate(x, locale, { weekday: 'short' })}</T>
                <T weight="semibold" size={17} color={x === date ? colors.primary : colors.ink}>{fmtDate(x, locale, { day: 'numeric' })}</T>
              </Pressable>
            ))}
          </ScrollView>
          {slots.loading && !slots.data ? <Loading /> : slots.error ? <ErrorNote message={t.common.error} onRetry={slots.reload} /> : !slots.data?.length ? <Empty title={t.booking.noSlots} /> : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
              {slots.data.map((s) => (
                <Pressable key={s.startAt} accessibilityRole="radio" accessibilityState={{ selected: slot?.startAt === s.startAt }} onPress={() => setSlot(s)}
                  style={{ width: '31%', height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: slot?.startAt === s.startAt ? colors.primary : colors.lineStrong, backgroundColor: slot?.startAt === s.startAt ? colors.primary : colors.surface }}>
                  <T color={slot?.startAt === s.startAt ? '#fff' : colors.ink}>{fmtTime(s.startAt, locale)}</T>
                </Pressable>
              ))}
            </View>
          )}
          <Button title={t.common.next} disabled={!slot} onPress={() => setStep('review')} />
        </>
      )}

      {step === 'review' && service && slot && (
        <>
          <Panel>
            <Row label={t.booking.doctor} value={pick(doctor?.name)} />
            <Row label={t.booking.service} value={pick(service.name)} />
            <Row label={t.booking.date} value={fmtDate(date, locale)} />
            <Row label={t.booking.slot} value={fmtTime(slot.startAt, locale)} />
            <Row label={t.booking.payment} value={t.booking.payAtClinic} />
          </Panel>
          {err ? <ErrorNote message={err} /> : null}
          <Button
            title={t.booking.confirmBooking}
            loading={busy}
            onPress={async () => {
              setBusy(true);
              setErr(null);
              try {
                const a = await api<AppointmentView>('/me/appointments', { method: 'POST', tenantId: clinic!.tenantId, body: { branchId, doctorId: d, serviceId: service.id, startAt: slot.startAt, source: 'PATIENT_APP', paymentMethod: 'CLINIC' } });
                router.replace(`/appointment/${a.id}?new=1`);
              } catch (e) {
                if (e instanceof ApiError && (e.code === 'SLOT_TAKEN' || e.code === 'SLOT_UNAVAILABLE')) {
                  setErr(t.booking.slotTaken);
                  setSlot(null);
                  setStep('time');
                } else setErr(t.common.error);
              } finally {
                setBusy(false);
              }
            }}
          />
        </>
      )}
    </Screen>
  );
}
