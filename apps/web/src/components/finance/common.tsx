'use client';
import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { useI18n, errorMessage } from '@/lib/i18n';
import { Badge } from '@/components/ui/primitives';
import { useFin, k } from './i18n';

const CODES: Record<string, { ar: string; en: string }> = {
  OVERPAYMENT: { ar: 'المبلغ أكبر من المتبقي على الفاتورة.', en: 'Amount is more than the remaining balance.' },
  CASHIER_CLOSED: { ar: 'افتحي الخزنة أولاً لتسجيل دفع نقدي.', en: 'Open the cashier first to take cash.' },
  REFUND_TOO_LARGE: { ar: 'المبلغ أكبر من المتاح للاسترداد.', en: 'Amount exceeds what can be refunded.' },
  HAS_PAYMENTS: { ar: 'لا يمكن الإلغاء وعليها مدفوعات — استردي أولاً.', en: 'Cannot void with payments — refund first.' },
  DISCOUNT_REASON_REQUIRED: { ar: 'اكتبي سبب الخصم أو تعديل السعر.', en: 'Enter a reason for the discount or price change.' },
  DISCOUNT_TOO_LARGE: { ar: 'الخصم أكبر من قيمة الفاتورة.', en: 'Discount is larger than the invoice.' },
  ONLINE_PAYMENT_UNAVAILABLE: { ar: 'الدفع الأونلاين غير مفعل بعد.', en: 'Online payment is not enabled yet.' },
  SESSION_OPEN: { ar: 'توجد خزنة مفتوحة بالفعل لهذا الفرع.', en: 'A cashier is already open for this branch.' },
  INVOICE_VOID: { ar: 'الفاتورة ملغاة.', en: 'Invoice is void.' },
  PRICE_REQUIRED: { ar: 'اكتبي سعر البند.', en: 'Enter the item price.' },
  DESCRIPTION_REQUIRED: { ar: 'اكتبي وصف البند.', en: 'Enter the item description.' },
  OPERATIVE_NOTES_REQUIRED: { ar: 'اكتبي تقرير العملية قبل تحديدها "تمت".', en: 'Write the operative report before marking it done.' },
  REASON_REQUIRED: { ar: 'اكتبي سبب الإلغاء.', en: 'Enter a cancellation reason.' },
  IDEMPOTENCY_CONFLICT: { ar: 'تم تسجيل هذه العملية من قبل ببيانات مختلفة.', en: 'This operation was already recorded with different data.' },
};

export function useAction() {
  const { t, locale } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      setError(CODES[code]?.[locale] ?? (code === 'FORBIDDEN' || code === 'VALIDATION_FAILED' ? (e as ApiError).message : errorMessage(code, t)));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

export function StatusBadge({ status }: { status: string }) {
  const d = useFin();
  const tone = status === 'PAID' ? 'primary' : status === 'VOID' ? 'neutral' : status === 'PARTIALLY_PAID' ? 'warning' : 'info';
  return <Badge tone={tone}>{k(d, `status_${status}`)}</Badge>;
}

export const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
export const firstOfMonth = (iso: string) => iso.slice(0, 8) + '01';
