'use client';
import { Field, Input, Select } from '@/components/ui/primitives';
import { useI18n } from '@/lib/i18n';

export type MaritalStatus = 'SINGLE' | 'MARRIED' | 'DIVORCED' | 'WIDOWED';
export interface MaritalValue { maritalStatus: MaritalStatus | ''; husbandName: string; marriageDate: string }
export const emptyMarital: MaritalValue = { maritalStatus: '', husbandName: '', marriageDate: '' };

const L = {
  ar: { status: 'الحالة الاجتماعية', none: '—', SINGLE: 'آنسة', MARRIED: 'متزوجة', DIVORCED: 'مطلقة', WIDOWED: 'أرملة', husband: 'اسم الزوج', marriageDate: 'تاريخ الزواج' },
  en: { status: 'Marital status', none: '—', SINGLE: 'Single', MARRIED: 'Married', DIVORCED: 'Divorced', WIDOWED: 'Widowed', husband: "Husband's name", marriageDate: 'Marriage date' },
};
export const useMaritalLabels = () => L[useI18n().locale];

/** Body fields for the API: husband details are sent only for married (or previously married) patients. */
export function maritalBody(v: MaritalValue) {
  if (!v.maritalStatus) return {};
  const keep = v.maritalStatus !== 'SINGLE';
  return { maritalStatus: v.maritalStatus, husbandName: keep ? v.husbandName.trim() || null : null, marriageDate: keep ? v.marriageDate || null : null };
}

export function MaritalFields({ value, onChange, idPrefix = 'm' }: { value: MaritalValue; onChange: (v: MaritalValue) => void; idPrefix?: string }) {
  const l = useMaritalLabels();
  const showHusband = value.maritalStatus === 'MARRIED' || value.maritalStatus === 'DIVORCED' || value.maritalStatus === 'WIDOWED';
  return (
    <>
      <Field label={l.status} htmlFor={`${idPrefix}-status`}>
        <Select id={`${idPrefix}-status`} value={value.maritalStatus} onChange={(e) => onChange({ ...value, maritalStatus: e.target.value as MaritalStatus | '' })}>
          <option value="">{l.none}</option>
          {(['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED'] as const).map((s) => <option key={s} value={s}>{l[s]}</option>)}
        </Select>
      </Field>
      {showHusband && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={l.husband} htmlFor={`${idPrefix}-husband`}><Input id={`${idPrefix}-husband`} value={value.husbandName} required={value.maritalStatus === 'MARRIED'} onChange={(e) => onChange({ ...value, husbandName: e.target.value })} /></Field>
          <Field label={l.marriageDate} htmlFor={`${idPrefix}-mdate`}><Input id={`${idPrefix}-mdate`} type="date" dir="ltr" value={value.marriageDate} onChange={(e) => onChange({ ...value, marriageDate: e.target.value })} /></Field>
        </div>
      )}
    </>
  );
}
