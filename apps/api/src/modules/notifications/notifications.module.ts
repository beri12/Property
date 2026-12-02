import { Global, Module } from '@nestjs/common';
import { LogTransport, NOTIFICATION_TRANSPORT, NotificationsService } from './notifications.service';

@Global()
@Module({
  providers: [
    // Swap for a real transport (SMTP/SES/SMS gateway) by NOTIFICATION_TRANSPORT.
    { provide: NOTIFICATION_TRANSPORT, useClass: LogTransport },
    NotificationsService,
  ],
  exports: [NotificationsService, NOTIFICATION_TRANSPORT],
})
export class NotificationsModule {}
