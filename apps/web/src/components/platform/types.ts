export interface Plan { id: string; code: string; nameEn: string; nameAr: string; priceEgp: string; billingPeriod: string; maxDoctors: number; maxBranches: number; maxStaff: number; modules: string[]; active: boolean }
export const MODULES = ['booking', 'queue', 'emr', 'pregnancy', 'ivf', 'surgeries', 'finance', 'crm'] as const;
export const MODULE_LABELS: Record<string, [string, string]> = {
  booking: ['الحجز', 'Booking'], queue: ['الطابور', 'Queue'], emr: ['السجل الطبي', 'Medical records'], pregnancy: ['متابعة الحمل', 'Pregnancy'],
  ivf: ['الحقن المجهري', 'IVF'], finance: ['المالية', 'Finance'], crm: ['التسويق والعملاء', 'CRM'],
};
export const statusTone = (s: string) => (s === 'ACTIVE' ? 'primary' : s === 'SUSPENDED' ? 'danger' : s === 'ONBOARDING' ? 'warning' : 'neutral') as 'primary' | 'danger' | 'warning' | 'neutral';
