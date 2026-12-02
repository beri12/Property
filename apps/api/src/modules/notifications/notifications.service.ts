import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import { ENV, type Env } from '../../config/env';

export type NotificationChannel = 'email' | 'sms';

export type NotificationTemplate =
  | 'email_verification'
  | 'password_reset'
  | 'phone_otp'
  | 'inquiry_received'
  | 'payment_succeeded'
  | 'payment_failed'
  | 'organization_invite';

export interface NotificationMessage {
  channel: NotificationChannel;
  to: string;
  template: NotificationTemplate;
  data: Record<string, string>;
}

/** A delivery transport (SMTP, SES, Twilio, Africa's Talking, WhatsApp…). */
export interface NotificationTransport {
  send(message: NotificationMessage): Promise<void>;
}

/**
 * Development transport: writes messages to the log and keeps the last 100 in
 * memory (used by e2e tests to read verification codes). Refused in production
 * by env validation.
 */
export class LogTransport implements NotificationTransport {
  private readonly logger = new Logger('Notifications');
  readonly outbox: NotificationMessage[] = [];

  async send(message: NotificationMessage): Promise<void> {
    this.outbox.push(message);
    if (this.outbox.length > 100) this.outbox.shift();
    this.logger.log(`[${message.channel}] → ${message.to} :: ${message.template} ${JSON.stringify(message.data)}`);
  }
}

export const NOTIFICATION_TRANSPORT = Symbol('NOTIFICATION_TRANSPORT');
const QUEUE = 'notifications';

/**
 * Notifications are enqueued on BullMQ (Redis) with retries so request
 * latency is not tied to email/SMS providers. Set NOTIFICATIONS_INLINE=true
 * to send synchronously (tests, single-process demos).
 */
@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private queue?: Queue<NotificationMessage>;
  private worker?: Worker<NotificationMessage>;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(NOTIFICATION_TRANSPORT) private readonly transport: NotificationTransport,
  ) {}

  onModuleInit(): void {
    if (this.env.NOTIFICATIONS_INLINE) return;
    const connection: ConnectionOptions = { url: this.env.REDIS_URL };
    this.queue = new Queue<NotificationMessage>(QUEUE, { connection });
    this.worker = new Worker<NotificationMessage>(QUEUE, (job) => this.transport.send(job.data), { connection });
    this.worker.on('failed', (job, err) => this.logger.error(`Notification job ${job?.id} failed: ${err.message}`));
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }

  async send(message: NotificationMessage): Promise<void> {
    if (!this.queue) return this.transport.send(message);
    await this.queue.add(message.template, message, {
      attempts: 5,
      backoff: { type: 'exponential', delay: 5_000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    });
  }
}
