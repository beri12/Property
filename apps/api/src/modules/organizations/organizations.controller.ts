import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import {
  addMemberSchema,
  createOrganizationSchema,
  Permission,
  updateMemberSchema,
  updateOrganizationSchema,
} from '@estatex/shared';
import { OrganizationsService } from './organizations.service';
import { zod } from '../../common/pipes/zod.pipe';
import { ApiZodBody } from '../../common/decorators/api-zod.decorator';
import { CurrentMembership, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import type { AuthUser, OrgMembership } from '../../common/types';

@ApiTags('organizations')
@ApiBearerAuth()
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly orgs: OrganizationsService) {}

  @Post()
  @ApiZodBody(createOrganizationSchema)
  create(@Body(zod(createOrganizationSchema)) body: z.output<typeof createOrganizationSchema>, @CurrentUser() user: AuthUser) {
    return this.orgs.create(user.id, body);
  }

  @Get(':orgId')
  @RequirePermissions(Permission.ORG_READ)
  get(@Param('orgId', ParseUUIDPipe) orgId: string) {
    return this.orgs.get(orgId);
  }

  @Patch(':orgId')
  @RequirePermissions(Permission.ORG_UPDATE)
  @ApiZodBody(updateOrganizationSchema)
  update(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Body(zod(updateOrganizationSchema)) body: z.output<typeof updateOrganizationSchema>,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orgs.update(orgId, user.id, body);
  }

  @Delete(':orgId')
  @HttpCode(204)
  @RequirePermissions(Permission.ORG_DELETE)
  async remove(@Param('orgId', ParseUUIDPipe) orgId: string, @CurrentUser() user: AuthUser) {
    await this.orgs.softDelete(orgId, user.id);
  }

  @Get(':orgId/members')
  @RequirePermissions(Permission.MEMBERS_READ)
  members(@Param('orgId', ParseUUIDPipe) orgId: string) {
    return this.orgs.members(orgId);
  }

  @Post(':orgId/members')
  @RequirePermissions(Permission.MEMBERS_MANAGE)
  @ApiZodBody(addMemberSchema)
  addMember(
    @Body(zod(addMemberSchema)) body: z.output<typeof addMemberSchema>,
    @CurrentMembership() membership: OrgMembership,
    @CurrentUser() user: AuthUser,
  ) {
    return this.orgs.addMember(membership, user.id, body);
  }

  @Patch(':orgId/members/:userId')
  @HttpCode(204)
  @RequirePermissions(Permission.MEMBERS_MANAGE)
  @ApiZodBody(updateMemberSchema)
  async updateMember(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body(zod(updateMemberSchema)) body: z.output<typeof updateMemberSchema>,
    @CurrentMembership() membership: OrgMembership,
    @CurrentUser() user: AuthUser,
  ) {
    await this.orgs.updateMemberRole(membership, user.id, userId, body.role);
  }

  @Delete(':orgId/members/:userId')
  @HttpCode(204)
  @RequirePermissions(Permission.MEMBERS_MANAGE)
  async removeMember(
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentMembership() membership: OrgMembership,
    @CurrentUser() user: AuthUser,
  ) {
    await this.orgs.removeMember(membership, user.id, userId);
  }
}
