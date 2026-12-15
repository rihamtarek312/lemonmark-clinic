import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { NOTIFICATIONS_QUEUE, NotificationsProcessor, NotificationsService } from './notifications.service';
import { SmsProvider, WhatsAppProvider } from './providers';

@Global()
@Module({
  imports: [BullModule.registerQueue({ name: NOTIFICATIONS_QUEUE })],
  providers: [NotificationsService, NotificationsProcessor, SmsProvider, WhatsAppProvider],
  exports: [NotificationsService, SmsProvider, WhatsAppProvider],
})
export class NotificationsModule {}
