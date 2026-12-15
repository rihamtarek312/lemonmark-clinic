import { Injectable, Logger } from '@nestjs/common';
import { env } from '../config/env';

/**
 * Messaging provider abstraction. Only providers that are actually implemented and tested are
 * listed here. WhatsApp Cloud API and a production SMS gateway are NOT connected yet — they need
 * credentials and a template approval process (see docs/TASKS.md). Until then messages are
 * recorded with status SKIPPED_NO_PROVIDER rather than pretending to be sent.
 */
export interface MessageProvider {
  readonly name: string;
  readonly available: boolean;
  send(to: string, text: string): Promise<void>;
}

const mask = (phone: string) => phone.replace(/^(\+\d{4})\d+(\d{2})$/, '$1••••••$2');

@Injectable()
export class SmsProvider implements MessageProvider {
  private readonly logger = new Logger('SMS');
  /** Test-only inbox (SMS_PROVIDER=memory). */
  static readonly memoryInbox: { to: string; text: string }[] = [];

  get name() {
    return env().SMS_PROVIDER;
  }
  get available() {
    return env().SMS_PROVIDER !== 'none';
  }

  async send(to: string, text: string): Promise<void> {
    switch (env().SMS_PROVIDER) {
      case 'console':
        // Development only (blocked in production by env validation).
        this.logger.warn(`[DEV SMS → ${mask(to)}] ${text}`);
        return;
      case 'memory':
        SmsProvider.memoryInbox.push({ to, text });
        return;
      default:
        throw new Error('No SMS provider configured');
    }
  }
}

@Injectable()
export class WhatsAppProvider implements MessageProvider {
  readonly name = 'whatsapp-cloud';
  get available() {
    // Intentionally false until the Cloud API integration is implemented and verified against Meta.
    // Credentials alone are not enough: WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID are read
    // here only so the readiness report can say whether they were supplied.
    return false;
  }
  async send(): Promise<void> {
    throw new Error('WhatsApp Cloud API integration not implemented yet');
  }
}
