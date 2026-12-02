import { Module } from '@nestjs/common';
import { EntitlementsModule } from './entitlements.module';
import { BillingService } from './billing.service';
import {
  AdminPaymentsController,
  PaymentWebhooksController,
  PlansController,
  SubscriptionLifecycleJob,
  SubscriptionsController,
} from './subscriptions.controller';
import { PAYMENT_PROVIDERS } from '../payments/payment-provider';
import { StripeAdapter } from '../payments/providers/stripe.adapter';
import { ManualAdapter } from '../payments/providers/manual.adapter';
import { CbeBirrAdapter, TelebirrAdapter } from '../payments/providers/ethiopian.adapters';
import { InquiriesModule } from '../inquiries/inquiries.module';

@Module({
  imports: [EntitlementsModule, InquiriesModule],
  controllers: [PlansController, SubscriptionsController, PaymentWebhooksController, AdminPaymentsController],
  providers: [
    BillingService,
    SubscriptionLifecycleJob,
    StripeAdapter,
    ManualAdapter,
    TelebirrAdapter,
    CbeBirrAdapter,
    {
      provide: PAYMENT_PROVIDERS,
      inject: [StripeAdapter, ManualAdapter, TelebirrAdapter, CbeBirrAdapter],
      useFactory: (...adapters: unknown[]) => adapters,
    },
  ],
  exports: [BillingService],
})
export class SubscriptionsModule {}
