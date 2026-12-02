import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppConfigModule } from './config/config.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuditModule } from './modules/audit/audit.service';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { StorageModule } from './modules/storage/storage.service';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { PropertiesModule } from './modules/properties/properties.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { CountriesModule } from './modules/countries/countries.controller';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { OrgPermissionsGuard } from './common/guards/org-permissions.guard';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { EnvelopeInterceptor } from './common/interceptors/envelope.interceptor';

@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    // Global default: 120 requests/min/IP; credential endpoints override lower.
    // For multi-instance deployments, back this with Redis storage.
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 120 }],
      skipIf: () => process.env.RATE_LIMIT_DISABLED === 'true',
    }),
    ScheduleModule.forRoot(),
    AuditModule,
    NotificationsModule,
    StorageModule,
    AuthModule,
    UsersModule,
    OrganizationsModule,
    PropertiesModule,
    SubscriptionsModule,
    CountriesModule,
  ],
  providers: [
    // Order matters: rate-limit → authenticate → authorize (tenant + RBAC).
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: OrgPermissionsGuard },
    { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
