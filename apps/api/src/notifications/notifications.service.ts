import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import { SmsProvider, WhatsAppProvider } from './providers';

export const NOTIFICATIONS_QUEUE = 'notifications';

/**
 * Message templates. They deliberately never include the service name, doctor specialty,
 * diagnosis or anything that could reveal fertility/pregnancy status on a lock screen.
 */
const TEMPLATES = {
  booking_confirmed: {
    ar: (p: any) => `${p.clinic}: تم تأكيد حجزك ${p.reference} يوم ${p.date} الساعة ${p.time}.`,
    en: (p: any) => `${p.clinic}: your booking ${p.reference} on ${p.date} at ${p.time} is confirmed.`,
  },
  booking_cancelled: {
    ar: (p: any) => `${p.clinic}: تم إلغاء حجزك ${p.reference}.`,
    en: (p: any) => `${p.clinic}: your booking ${p.reference} has been cancelled.`,
  },
  queue_almost_turn: {
    ar: (p: any) => `${p.clinic}: دورك اقترب (${p.ahead} قبلك). من فضلك كوني قريبة من العيادة.`,
    en: (p: any) => `${p.clinic}: your turn is coming up (${p.ahead} ahead). Please stay close to the clinic.`,
  },
  queue_called: {
    ar: (p: any) => `${p.clinic}: حان دورك — رقم ${p.ticket}.`,
    en: (p: any) => `${p.clinic}: it's your turn — ticket ${p.ticket}.`,
  },
} as const;
export type TemplateKey = keyof typeof TEMPLATES;

interface JobData {
  notificationId: string;
  tenantId: string;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');
  constructor(
    private readonly db: PrismaService,
    @InjectQueue(NOTIFICATIONS_QUEUE) private readonly queue: Queue<JobData>,
  ) {}

  /** Call after the business transaction commits. Failures here never roll back a booking. */
  async enqueue(tenantId: string, patientId: string, template: TemplateKey, params: Record<string, string | number>) {
    try {
      const n = await this.db.withTenant(tenantId, async (tx) => {
        const [patient, tenant] = await Promise.all([
          tx.patient.findFirstOrThrow({ where: { tenantId, id: patientId }, select: { phone: true, account: { select: { preferredLocale: true } } } }),
          tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { nameAr: true, nameEn: true, defaultLocale: true } }),
        ]);
        const locale = (patient.account?.preferredLocale ?? tenant.defaultLocale) === 'en' ? 'en' : 'ar';
        const clinic = locale === 'ar' ? tenant.nameAr : tenant.nameEn;
        return tx.notification.create({
          data: { tenantId, patientId, channel: 'SMS', template, payload: { to: patient.phone, locale, params: { ...params, clinic } } },
        });
      });
      await this.queue.add('send', { notificationId: n.id, tenantId }, { attempts: 3, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 1000 });
    } catch (e) {
      this.logger.error(`enqueue failed: ${(e as Error).message}`);
    }
  }
}

@Processor(NOTIFICATIONS_QUEUE)
export class NotificationsProcessor extends WorkerHost {
  constructor(private readonly db: PrismaService, private readonly sms: SmsProvider, private readonly wa: WhatsAppProvider) {
    super();
  }

  async process(job: Job<JobData>) {
    const { notificationId, tenantId } = job.data;
    const n = await this.db.withTenant(tenantId, (tx) => tx.notification.findFirst({ where: { tenantId, id: notificationId } }));
    if (!n || n.status === 'SENT') return;
    const { to, locale, params } = n.payload as any;
    const text = TEMPLATES[n.template as TemplateKey][locale as 'ar' | 'en'](params);
    const provider = this.wa.available ? this.wa : this.sms.available ? this.sms : null;
    if (!provider) {
      await this.db.withTenant(tenantId, (tx) => tx.notification.update({ where: { id: n.id }, data: { status: 'SKIPPED_NO_PROVIDER' } }));
      return;
    }
    try {
      await provider.send(to, text);
      await this.db.withTenant(tenantId, (tx) => tx.notification.update({ where: { id: n.id }, data: { status: 'SENT', sentAt: new Date() } }));
    } catch (e) {
      await this.db.withTenant(tenantId, (tx) =>
        tx.notification.update({ where: { id: n.id }, data: { status: 'FAILED', error: (e as Error).message.slice(0, 200) } }),
      );
      throw e;
    }
  }
}
