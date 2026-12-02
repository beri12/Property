import { Module } from '@nestjs/common';
import { InquiriesService } from './inquiries.service';
import { EntitlementsModule } from '../subscriptions/entitlements.module';

@Module({ imports: [EntitlementsModule], providers: [InquiriesService], exports: [InquiriesService] })
export class InquiriesModule {}
