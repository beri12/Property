import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { updateProfileSchema } from '@estatex/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { zod } from '../../common/pipes/zod.pipe';
import { ApiZodBody } from '../../common/decorators/api-zod.decorator';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { toUserDto, userWithRelations } from './user.mapper';
import type { AuthUser } from '../../common/types';

@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async me(@CurrentUser() user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: userWithRelations });
    return toUserDto(u);
  }

  @Patch()
  @ApiZodBody(updateProfileSchema)
  async update(@CurrentUser() user: AuthUser, @Body(zod(updateProfileSchema)) body: z.output<typeof updateProfileSchema>) {
    const { phone, ...profile } = body;
    const current = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    const u = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        // Changing the phone clears its verification; it must be re-verified via OTP.
        ...(phone && phone !== current.phone ? { phone, phoneVerified: null } : {}),
        profile: { update: profile },
      },
      include: userWithRelations,
    });
    return toUserDto(u);
  }
}
