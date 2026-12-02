import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { checkoutSchema, PaymentProviderCode, Permission } from '@estatex/shared';
import { BillingService } from './billing.service';
import { EntitlementsService } from './entitlements.service';
import { zod } from '../../common/pipes/zod.pipe';
import { ApiZodBody } from '../../common/decorators/api-zod.decorator';
import { CurrentUser, Public, RequirePermissions, RequirePlatformRole } from '../../common/decorators/auth.decorators';
import type { AuthedRequest, AuthUser } from '../../common/types';

const trialSchema = z.object({ planCode: z.enum(['STARTER', 'PROFESSIONAL', 'BUSINESS']) });

@ApiTags('billing')
@Controller()
export class PlansController {
  constructor(private readonly billing: BillingService) {}

  @Public()
  @Get('plans')
  @ApiOperation({ summary: 'Public subscription plans with prices per currency' })
  plans() {
    return this.billing.listPlans();
  }
}

@ApiTags('workspace: billing')
@ApiBearerAuth()
@Controller('organizations/:orgId/subscription')
export class SubscriptionsController {
  constructor(
    private readonly billing: BillingService,
    private readonly entitlements: EntitlementsService,
  ) {}

  @Get()
  @RequirePermissions(Permission.BILLING_READ)
  current(@Param('orgId', ParseUUIDPipe) orgId: string) {
    return this.billing.current(orgId);
  }

  @Get('usage')
  @RequirePermissions(Permission.ORG_READ)
  usage(@Param('orgId', ParseUUIDPipe) orgId: string) {
    return this.entitlements.usage(orgId);
  }

  @Get('providers')
  @RequirePermissions(Permission.BILLING_READ)
  @ApiOperation({ summary: "Payment methods available in the organization's country" })
  providers(@Param('orgId', ParseUUIDPipe) orgId: string) {
    return this.billing.availableProviders(orgId);
  }

  @Post('trial')
  @RequirePermissions(Permission.BILLING_MANAGE)
  @ApiZodBody(trialSchema)
  trial(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Body(zod(trialSchema)) body: z.output<typeof trialSchema>,
    @CurrentUser() user: AuthUser,
  ) {
    return this.billing.startTrial(orgId, user.id, body.planCode);
  }

  @Post('checkout')
  @RequirePermissions(Permission.BILLING_MANAGE)
  @ApiHeader({ name: 'Idempotency-Key', required: false, description: 'Retries with the same key return the same payment' })
  @ApiZodBody(checkoutSchema)
  checkout(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Body(zod(checkoutSchema)) body: z.output<typeof checkoutSchema>,
    @CurrentUser() user: AuthUser,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.billing.checkout(orgId, user.id, body, idempotencyKey?.slice(0, 100));
  }

  @Post('cancel')
  @HttpCode(200)
  @RequirePermissions(Permission.BILLING_MANAGE)
  cancel(@Param('orgId', ParseUUIDPipe) orgId: string, @CurrentUser() user: AuthUser) {
    return this.billing.cancel(orgId, user.id);
  }

  @Get('invoices')
  @RequirePermissions(Permission.BILLING_READ)
  invoices(@Param('orgId', ParseUUIDPipe) orgId: string) {
    return this.billing.invoices(orgId);
  }

  @Get('payments')
  @RequirePermissions(Permission.BILLING_READ)
  payments(@Param('orgId', ParseUUIDPipe) orgId: string) {
    return this.billing.payments(orgId);
  }
}

const providerParam = z.enum(PaymentProviderCode);

@ApiTags('webhooks')
@Controller('webhooks/payments')
export class PaymentWebhooksController {
  constructor(private readonly billing: BillingService) {}

  @Public()
  @Post(':provider')
  @HttpCode(200)
  @ApiOperation({ summary: 'Provider webhook endpoint (signature-verified, idempotent)' })
  handle(@Param('provider', zod(providerParam)) provider: z.output<typeof providerParam>, @Req() req: AuthedRequest) {
    return this.billing.handleWebhook(provider, req.rawBody ?? Buffer.from(''), req.headers);
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin/payments')
export class AdminPaymentsController {
  constructor(private readonly billing: BillingService) {}

  @Post(':id/confirm')
  @HttpCode(200)
  @RequirePlatformRole('SUPER_ADMIN', 'FINANCE_ADMIN')
  @ApiOperation({ summary: 'Finance admin confirms a manual (bank transfer) payment was received' })
  async confirm(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.billing.markPaymentSucceeded(id, { confirmedById: user.id });
    return { ok: true };
  }
}

@Injectable()
export class SubscriptionLifecycleJob {
  private readonly logger = new Logger(SubscriptionLifecycleJob.name);
  constructor(private readonly billing: BillingService) {}

  @Cron(CronExpression.EVERY_HOUR)
  async run() {
    const r = await this.billing.runLifecycle();
    if (r.toGrace || r.expired) this.logger.log(`Subscriptions: ${r.toGrace} entered grace, ${r.expired} expired`);
  }
}
