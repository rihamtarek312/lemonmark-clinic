'use client';
import { useState } from 'react';
import { Select } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { pick } from '@/lib/utils';

export function useDoctorChoice() {
  const { catalog, membership } = useSession();
  const [doctorId, setDoctorId] = useState<string | null>(null);
  const chosen = doctorId ?? membership.doctorId ?? catalog?.doctors[0]?.id ?? null;
  return { doctorId: chosen, setDoctorId, doctors: catalog?.doctors ?? [] };
}

export function DoctorSelect({ value, onChange }: { value: string | null; onChange: (v: string) => void }) {
  const { catalog } = useSession();
  const { t, locale } = useI18n();
  if (!catalog || catalog.doctors.length < 2) return null;
  return (
    <Select aria-label={t.booking.doctor} className="w-56" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      {catalog.doctors.map((d) => <option key={d.id} value={d.id}>{pick(d.name, locale)}</option>)}
    </Select>
  );
}

