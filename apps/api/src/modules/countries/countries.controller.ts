import { Controller, Get, Module } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { CountryDto } from '@estatex/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { Public } from '../../common/decorators/auth.decorators';

@ApiTags('reference')
@Controller()
export class CountriesController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('countries')
  async list(): Promise<CountryDto[]> {
    const rows = await this.prisma.country.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } });
    return rows.map((c) => ({
      code: c.code as CountryDto['code'],
      name: c.name,
      defaultCurrency: c.defaultCurrency as CountryDto['defaultCurrency'],
      locales: c.locales,
      timeZone: c.timeZone,
    }));
  }

  @Public()
  @Get('health')
  async health() {
    await this.prisma.$queryRaw`SELECT 1`;
    return { status: 'ok', time: new Date().toISOString() };
  }
}

@Module({ controllers: [CountriesController] })
export class CountriesModule {}
