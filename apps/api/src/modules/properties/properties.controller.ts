import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import {
  CountryCode,
  createInquirySchema,
  createPropertySchema,
  ListingStatus,
  paginationSchema,
  Permission,
  propertySearchSchema,
  updateInquirySchema,
  updatePropertySchema,
} from '@estatex/shared';
import { PropertiesService } from './properties.service';
import { PropertySearchService } from './property-search.service';
import { InquiriesService } from '../inquiries/inquiries.service';
import { zod } from '../../common/pipes/zod.pipe';
import { ApiZodBody, ApiZodQuery } from '../../common/decorators/api-zod.decorator';
import { CurrentMembership, CurrentUser, Public, RequirePermissions } from '../../common/decorators/auth.decorators';
import { IMAGE_CONTENT_TYPES, type ImageContentType } from '../storage/storage.service';
import type { AuthUser, OrgMembership } from '../../common/types';

const featuredQuery = z.object({
  countryCode: z.enum(CountryCode).optional(),
  limit: z.coerce.number().int().min(1).max(24).default(10),
});
const orgListQuery = paginationSchema.extend({ status: z.enum(ListingStatus).optional() });
const uploadUrlSchema = z.object({
  contentType: z.enum(Object.keys(IMAGE_CONTENT_TYPES) as [ImageContentType, ...ImageContentType[]]),
  sizeBytes: z.number().int().positive(),
});
const attachImageSchema = z.object({
  storageKey: z.string().min(10).max(400),
  alt: z.string().max(200).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});

/* ------------------------------------------------------------------ */
/* Public marketplace                                                  */
/* ------------------------------------------------------------------ */

@ApiTags('marketplace')
@Controller('properties')
export class MarketplaceController {
  constructor(
    private readonly properties: PropertiesService,
    private readonly search: PropertySearchService,
    private readonly inquiries: InquiriesService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Search published listings (full-text, filters, map bbox, cursor pagination)' })
  @ApiZodQuery(propertySearchSchema)
  searchListings(@Query(zod(propertySearchSchema)) q: z.output<typeof propertySearchSchema>, @CurrentUser() user?: AuthUser) {
    return this.search.search(q, user?.id);
  }

  @Public()
  @Get('featured')
  @ApiZodQuery(featuredQuery)
  featured(@Query(zod(featuredQuery)) q: z.output<typeof featuredQuery>, @CurrentUser() user?: AuthUser) {
    return this.search.featured(q.countryCode, q.limit, user?.id);
  }

  @Public()
  @Get(':idOrSlug')
  get(@Param('idOrSlug') idOrSlug: string, @CurrentUser() user?: AuthUser) {
    return this.properties.getPublic(idOrSlug, user?.id);
  }

  @Public()
  @Get(':id/similar')
  similar(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    return this.search.similar(id, user?.id);
  }

  @ApiBearerAuth()
  @Put(':id/favorite')
  favorite(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.properties.addFavorite(user.id, id);
  }

  @ApiBearerAuth()
  @Delete(':id/favorite')
  @HttpCode(204)
  async unfavorite(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.properties.removeFavorite(user.id, id);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':id/inquiries')
  @ApiOperation({ summary: 'Contact the listing agent / request a viewing (guests must give name + email or phone)' })
  @ApiZodBody(createInquirySchema)
  inquire(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(createInquirySchema)) body: z.output<typeof createInquirySchema>,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.inquiries.create(id, body, user?.id);
  }
}

/* ------------------------------------------------------------------ */
/* Current user's marketplace data                                     */
/* ------------------------------------------------------------------ */

@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
export class MyMarketplaceController {
  constructor(
    private readonly properties: PropertiesService,
    private readonly inquiries: InquiriesService,
  ) {}

  @Get('favorites')
  @ApiZodQuery(paginationSchema)
  favorites(@Query(zod(paginationSchema)) q: z.output<typeof paginationSchema>, @CurrentUser() user: AuthUser) {
    return this.properties.listFavorites(user.id, q.cursor, q.limit);
  }

  @Get('inquiries')
  @ApiZodQuery(paginationSchema)
  myInquiries(@Query(zod(paginationSchema)) q: z.output<typeof paginationSchema>, @CurrentUser() user: AuthUser) {
    return this.inquiries.listForUser(user.id, q.cursor, q.limit);
  }
}

/* ------------------------------------------------------------------ */
/* Organization workspace: listings + leads                            */
/* ------------------------------------------------------------------ */

@ApiTags('workspace: listings')
@ApiBearerAuth()
@Controller('organizations/:orgId')
export class OrgPropertiesController {
  constructor(
    private readonly properties: PropertiesService,
    private readonly inquiries: InquiriesService,
  ) {}

  @Get('properties')
  @RequirePermissions(Permission.PROPERTIES_READ)
  @ApiZodQuery(orgListQuery)
  list(@Param('orgId', ParseUUIDPipe) orgId: string, @Query(zod(orgListQuery)) q: z.output<typeof orgListQuery>) {
    return this.properties.listForOrg(orgId, q.status, q.cursor, q.limit);
  }

  @Get('properties/:id')
  @RequirePermissions(Permission.PROPERTIES_READ)
  get(@Param('orgId', ParseUUIDPipe) orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.properties.getForOrg(orgId, id);
  }

  @Post('properties')
  @RequirePermissions(Permission.PROPERTIES_CREATE)
  @ApiOperation({ summary: 'Create a draft listing (publishing consumes a plan slot)' })
  @ApiZodBody(createPropertySchema)
  create(
    @Body(zod(createPropertySchema)) body: z.output<typeof createPropertySchema>,
    @CurrentMembership() m: OrgMembership,
    @CurrentUser() user: AuthUser,
  ) {
    return this.properties.create(m, user.id, body);
  }

  @Patch('properties/:id')
  @RequirePermissions(Permission.PROPERTIES_UPDATE)
  @ApiZodBody(updatePropertySchema)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(updatePropertySchema)) body: z.output<typeof updatePropertySchema>,
    @CurrentMembership() m: OrgMembership,
    @CurrentUser() user: AuthUser,
  ) {
    return this.properties.update(m, user.id, id, body);
  }

  @Post('properties/:id/publish')
  @HttpCode(200)
  @RequirePermissions(Permission.PROPERTIES_PUBLISH)
  publish(@Param('id', ParseUUIDPipe) id: string, @CurrentMembership() m: OrgMembership, @CurrentUser() user: AuthUser) {
    return this.properties.publish(m, user.id, id);
  }

  @Post('properties/:id/archive')
  @HttpCode(200)
  @RequirePermissions(Permission.PROPERTIES_UPDATE)
  archive(@Param('id', ParseUUIDPipe) id: string, @CurrentMembership() m: OrgMembership, @CurrentUser() user: AuthUser) {
    return this.properties.archive(m, user.id, id);
  }

  @Delete('properties/:id')
  @HttpCode(204)
  @RequirePermissions(Permission.PROPERTIES_DELETE)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentMembership() m: OrgMembership, @CurrentUser() user: AuthUser) {
    await this.properties.remove(m, user.id, id);
  }

  @Post('properties/:id/images/upload-url')
  @RequirePermissions(Permission.PROPERTIES_UPDATE)
  @ApiOperation({ summary: 'Get a presigned PUT URL for a listing image (JPEG/PNG/WebP/AVIF, ≤15 MB)' })
  @ApiZodBody(uploadUrlSchema)
  uploadUrl(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(uploadUrlSchema)) body: z.output<typeof uploadUrlSchema>,
    @CurrentMembership() m: OrgMembership,
    @CurrentUser() user: AuthUser,
  ) {
    return this.properties.createImageUploadUrl(m, user.id, id, body.contentType, body.sizeBytes);
  }

  @Post('properties/:id/images')
  @RequirePermissions(Permission.PROPERTIES_UPDATE)
  @ApiOperation({ summary: 'Attach an uploaded image (verified in storage before saving)' })
  @ApiZodBody(attachImageSchema)
  attachImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(attachImageSchema)) body: z.output<typeof attachImageSchema>,
    @CurrentMembership() m: OrgMembership,
    @CurrentUser() user: AuthUser,
  ) {
    return this.properties.attachImage(m, user.id, id, body);
  }

  @Delete('properties/:id/images/:imageId')
  @RequirePermissions(Permission.PROPERTIES_UPDATE)
  removeImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @CurrentMembership() m: OrgMembership,
    @CurrentUser() user: AuthUser,
  ) {
    return this.properties.removeImage(m, user.id, id, imageId);
  }

  @Get('inquiries')
  @RequirePermissions(Permission.INQUIRIES_READ)
  @ApiZodQuery(paginationSchema)
  listInquiries(@Param('orgId', ParseUUIDPipe) orgId: string, @Query(zod(paginationSchema)) q: z.output<typeof paginationSchema>) {
    return this.inquiries.listForOrg(orgId, q.cursor, q.limit);
  }

  @Patch('inquiries/:id')
  @RequirePermissions(Permission.INQUIRIES_MANAGE)
  @ApiZodBody(updateInquirySchema)
  updateInquiry(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(updateInquirySchema)) body: z.output<typeof updateInquirySchema>,
  ) {
    return this.inquiries.updateStatus(orgId, id, body.status);
  }
}
