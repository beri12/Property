import { Module } from '@nestjs/common';
import { MarketplaceController, MyMarketplaceController, OrgPropertiesController } from './properties.controller';
import { PropertiesService } from './properties.service';
import { PropertySearchService } from './property-search.service';
import { EntitlementsModule } from '../subscriptions/entitlements.module';
import { InquiriesModule } from '../inquiries/inquiries.module';

@Module({
  imports: [EntitlementsModule, InquiriesModule],
  controllers: [MarketplaceController, MyMarketplaceController, OrgPropertiesController],
  providers: [PropertiesService, PropertySearchService],
})
export class PropertiesModule {}
