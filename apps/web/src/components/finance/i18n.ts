'use client';
import { useI18n } from '@/lib/i18n';

const ar = {
  finance: 'المالية', invoices: 'الفواتير', invoice: 'فاتورة', newInvoice: 'فاتورة جديدة', cashier: 'الخزنة', expenses: 'المصروفات', reports: 'التقارير المالية',
  number: 'الرقم', patient: 'المريضة', total: 'الإجمالي', paid: 'المدفوع', balance: 'المتبقي', status: 'الحالة', date: 'التاريخ', items: 'البنود', subtotal: 'قبل الخصم',
  discount: 'الخصم', discountReason: 'سبب الخصم', addItem: 'إضافة بند', service: 'الخدمة', description: 'الوصف', qty: 'الكمية', price: 'السعر', create: 'إنشاء الفاتورة',
  pay: 'تسجيل دفعة', amount: 'المبلغ', method: 'طريقة الدفع', reference: 'رقم العملية', refund: 'استرداد', reason: 'السبب', void: 'إلغاء الفاتورة', print: 'طباعة',
  payments: 'المدفوعات', refunds: 'المرتجعات', from: 'من', to: 'إلى', search: 'بحث بالاسم أو الرقم', all: 'الكل',
  openSession: 'فتح الخزنة', closeSession: 'تقفيل الخزنة', openingFloat: 'رصيد الفتح', countedCash: 'النقدية الفعلية', expectedCash: 'النقدية المتوقعة', difference: 'الفرق',
  sessionOpen: 'الخزنة مفتوحة', sessionClosed: 'لا توجد خزنة مفتوحة لهذا الفرع', openedAt: 'فتحت', closedAt: 'قفلت', history: 'السجل', notes: 'ملاحظات',
  category: 'البند', addExpense: 'إضافة مصروف', exportXlsx: 'تنزيل Excel', invoiced: 'إجمالي الفواتير', collected: 'المحصل', netCollected: 'صافي التحصيل', outstanding: 'مستحقات',
  net: 'الصافي بعد المصروفات', byMethod: 'حسب طريقة الدفع', byService: 'حسب الخدمة', byDoctor: 'حسب الطبيب', byBranch: 'حسب الفرع', daily: 'يومياً', branch: 'الفرع', doctor: 'الطبيب',
  onlineNote: 'الدفع الأونلاين غير مفعل بعد — يتم ربطه لاحقاً بمزود الدفع.', cashNeedsSession: 'الدفع النقدي يحتاج خزنة مفتوحة.', fromAppointment: 'فاتورة للموعد', open: 'فتح',
  status_ISSUED: 'غير مدفوعة', status_PARTIALLY_PAID: 'مدفوعة جزئياً', status_PAID: 'مدفوعة', status_VOID: 'ملغاة',
  m_CASH: 'نقدي', m_CARD: 'بطاقة', m_ONLINE: 'أونلاين', m_TRANSFER: 'تحويل', m_WALLET: 'محفظة إلكترونية',
  // CRM
  crm: 'التسويق والمتابعة', pipeline: 'العملاء المحتملين', tasks: 'المتابعات', campaigns: 'الحملات', crmReports: 'تقارير التسويق', feedback: 'آراء المرضى',
  newLead: 'عميل محتمل جديد', name: 'الاسم', phone: 'الموبايل', source: 'المصدر', campaign: 'الحملة', none: 'بدون', stage: 'المرحلة', activity: 'النشاط',
  logCall: 'مكالمة', logWhatsapp: 'واتساب', logNote: 'ملاحظة', linkBooking: 'ربط بحجز', bookingRef: 'رقم الحجز', link: 'ربط', addTask: 'متابعة جديدة', title: 'العنوان', due: 'الموعد',
  done: 'تم', overdue: 'متأخرة', spend: 'الإنفاق', leads: 'العملاء', booked: 'حجزوا', attended: 'حضروا', bookingRate: 'نسبة الحجز', attendanceRate: 'نسبة الحضور',
  costPerBooking: 'تكلفة الحجز', costPerAttended: 'تكلفة الحضور', revenue: 'إيراد منسوب', addCampaign: 'حملة جديدة', start: 'البداية', end: 'النهاية', average: 'المتوسط', ratings: 'تقييم',
  revenueNote: 'الإيراد المنسوب = مدفوعات المرضى المرتبطين بعد تاريخ تسجيلهم كعملاء. لا تُرسل أي بيانات صحية لمنصات الإعلانات.',
  feedbackNote: 'الآراء تظهر بدون أسماء أو تفاصيل زيارة.', closedReason: 'سبب الإغلاق', mine: 'المسندة لي',
  s_NEW: 'جديد', s_CONTACTED: 'تم التواصل', s_INTERESTED: 'مهتم', s_APPOINTMENT_BOOKED: 'حجز موعد', s_CONFIRMED: 'مؤكد', s_ATTENDED: 'حضر', s_NO_SHOW: 'لم يحضر', s_CLOSED: 'مغلق',
  src_FACEBOOK: 'فيسبوك', src_INSTAGRAM: 'إنستجرام', src_GOOGLE: 'جوجل', src_TIKTOK: 'تيك توك', src_WHATSAPP: 'واتساب', src_WEBSITE: 'الموقع', src_REFERRAL: 'ترشيح', src_WALK_IN: 'حضور مباشر', src_OTHER: 'أخرى',
  a_CALL: 'مكالمة', a_WHATSAPP: 'واتساب', a_NOTE: 'ملاحظة', a_STAGE: 'تغيير مرحلة',
};
const en: typeof ar = {
  finance: 'Finance', invoices: 'Invoices', invoice: 'Invoice', newInvoice: 'New invoice', cashier: 'Cashier', expenses: 'Expenses', reports: 'Financial reports',
  number: 'Number', patient: 'Patient', total: 'Total', paid: 'Paid', balance: 'Balance', status: 'Status', date: 'Date', items: 'Items', subtotal: 'Subtotal',
  discount: 'Discount', discountReason: 'Discount reason', addItem: 'Add item', service: 'Service', description: 'Description', qty: 'Qty', price: 'Price', create: 'Create invoice',
  pay: 'Record payment', amount: 'Amount', method: 'Method', reference: 'Reference', refund: 'Refund', reason: 'Reason', void: 'Void invoice', print: 'Print',
  payments: 'Payments', refunds: 'Refunds', from: 'From', to: 'To', search: 'Search name or number', all: 'All',
  openSession: 'Open cashier', closeSession: 'Close cashier', openingFloat: 'Opening float', countedCash: 'Counted cash', expectedCash: 'Expected cash', difference: 'Difference',
  sessionOpen: 'Cashier is open', sessionClosed: 'No open cashier for this branch', openedAt: 'Opened', closedAt: 'Closed', history: 'History', notes: 'Notes',
  category: 'Category', addExpense: 'Add expense', exportXlsx: 'Download Excel', invoiced: 'Invoiced', collected: 'Collected', netCollected: 'Net collected', outstanding: 'Outstanding',
  net: 'Net after expenses', byMethod: 'By payment method', byService: 'By service', byDoctor: 'By doctor', byBranch: 'By branch', daily: 'Daily', branch: 'Branch', doctor: 'Doctor',
  onlineNote: 'Online payment is not enabled yet — it will be connected to a payment provider later.', cashNeedsSession: 'Cash payments need an open cashier.', fromAppointment: 'Invoice visit', open: 'Open',
  status_ISSUED: 'Unpaid', status_PARTIALLY_PAID: 'Partially paid', status_PAID: 'Paid', status_VOID: 'Void',
  m_CASH: 'Cash', m_CARD: 'Card', m_ONLINE: 'Online', m_TRANSFER: 'Transfer', m_WALLET: 'Mobile wallet',
  crm: 'Marketing & CRM', pipeline: 'Leads', tasks: 'Follow-ups', campaigns: 'Campaigns', crmReports: 'Marketing reports', feedback: 'Patient feedback',
  newLead: 'New lead', name: 'Name', phone: 'Mobile', source: 'Source', campaign: 'Campaign', none: 'None', stage: 'Stage', activity: 'Activity',
  logCall: 'Call', logWhatsapp: 'WhatsApp', logNote: 'Note', linkBooking: 'Link booking', bookingRef: 'Booking reference', link: 'Link', addTask: 'New follow-up', title: 'Title', due: 'Due',
  done: 'Done', overdue: 'Overdue', spend: 'Spend', leads: 'Leads', booked: 'Booked', attended: 'Attended', bookingRate: 'Booking rate', attendanceRate: 'Attendance rate',
  costPerBooking: 'Cost / booking', costPerAttended: 'Cost / attended', revenue: 'Attributed revenue', addCampaign: 'New campaign', start: 'Start', end: 'End', average: 'Average', ratings: 'ratings',
  revenueNote: 'Attributed revenue = payments by linked patients after they became leads. No health data is ever sent to ad platforms.',
  feedbackNote: 'Feedback is shown without names or visit details.', closedReason: 'Close reason', mine: 'Assigned to me',
  s_NEW: 'New', s_CONTACTED: 'Contacted', s_INTERESTED: 'Interested', s_APPOINTMENT_BOOKED: 'Booked', s_CONFIRMED: 'Confirmed', s_ATTENDED: 'Attended', s_NO_SHOW: 'No-show', s_CLOSED: 'Closed',
  src_FACEBOOK: 'Facebook', src_INSTAGRAM: 'Instagram', src_GOOGLE: 'Google', src_TIKTOK: 'TikTok', src_WHATSAPP: 'WhatsApp', src_WEBSITE: 'Website', src_REFERRAL: 'Referral', src_WALK_IN: 'Walk-in', src_OTHER: 'Other',
  a_CALL: 'Call', a_WHATSAPP: 'WhatsApp', a_NOTE: 'Note', a_STAGE: 'Stage change',
};
export type FinDict = typeof ar;
export const useFin = () => {
  const { locale } = useI18n();
  return locale === 'ar' ? ar : en;
};
export const k = (d: FinDict, key: string) => (d as Record<string, string>)[key] ?? key;
export const METHODS = ['CASH', 'CARD', 'TRANSFER', 'WALLET', 'ONLINE'] as const;
export const STAGES = ['NEW', 'CONTACTED', 'INTERESTED', 'APPOINTMENT_BOOKED', 'CONFIRMED', 'ATTENDED', 'NO_SHOW', 'CLOSED'] as const;
export const SOURCES = ['FACEBOOK', 'INSTAGRAM', 'GOOGLE', 'TIKTOK', 'WHATSAPP', 'WEBSITE', 'REFERRAL', 'WALK_IN', 'OTHER'] as const;
