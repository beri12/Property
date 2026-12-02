import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DEFAULT_PLAN_ENTITLEMENTS, type Entitlements, type QuotaKey, type UsageDto } from '@estatex/shared';
import { PrismaService } from '../../prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';

type Tx = Prisma.TransactionClient;

const ACTIVE_LISTING_STATUSES = ['PUBLISHED', 'PENDING_REVIEW'] as const;

export class PlanLimitException extends HttpException {
  constructor(key: QuotaKey, limit: number) {
    super(
      {
        code: 'PLAN_LIMIT_REACHED',
        message: `Your plan allows ${limit} ${key
          .replace(/^max|^monthly/, '')
          .replace(/([A-Z])/g, ' $1')
          .trim()
          .toLowerCase()}. Upgrade to add more.`,
        details: { entitlement: key, limit },
      },
      HttpStatus.PAYMENT_REQUIRED,
    );
  }
}

/**
 * Resolves an organization's effective entitlements from its subscription and
 * enforces quotas server-side. All quota checks run inside a transaction holding
 * a per-organization advisory lock so concurrent requests cannot exceed limits.
 */
@Injectable()
export class EntitlementsService {
  constructor(private readonly prisma: PrismaService) {}

  async getEntitlements(organizationId: string, tx: Tx = this.prisma): Promise<Entitlements> {
    const now = new Date();
    const sub = await tx.subscription.findFirst({
      where: {
        organizationId,
        // A pre-paid renewal/downgrade that has not started yet does not apply.
        currentPeriodStart: { lte: now },
        OR: [
          { status: { in: ['TRIALING', 'ACTIVE'] }, currentPeriodEnd: { gt: now } },
          { status: { in: ['GRACE_PERIOD', 'PAST_DUE'] }, graceEndsAt: { gt: now } },
          // Canceled but still inside the paid period.
          { status: 'CANCELED', currentPeriodEnd: { gt: now } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });
    if (sub) return { ...DEFAULT_PLAN_ENTITLEMENTS.FREE, ...(sub.plan.entitlements as Partial<Entitlements>) };

    const free = await tx.subscriptionPlan.findUnique({ where: { code: 'FREE' } });
    return { ...DEFAULT_PLAN_ENTITLEMENTS.FREE, ...((free?.entitlements as Partial<Entitlements> | undefined) ?? {}) };
  }

  async currentUsage(organizationId: string, tx: Tx = this.prisma): Promise<Record<QuotaKey, number>> {
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    // Sequential on purpose: `tx` may be a single transaction connection.
    const activeListings = await tx.property.count({
      where: { organizationId, deletedAt: null, status: { in: [...ACTIVE_LISTING_STATUSES] } },
    });
    const teamMembers = await tx.organizationMember.count({ where: { organizationId } });
    const leads = await tx.propertyInquiry.count({ where: { organizationId, createdAt: { gte: monthStart } } });
    return {
      maxActiveListings: activeListings,
      maxTeamMembers: teamMembers,
      monthlyLeads: leads,
      // Implemented in later phases (developer portal, branches, media storage).
      maxBranches: 0,
      maxProjects: 0,
      maxUnits: 0,
      storageMb: 0,
    };
  }

  async usage(organizationId: string): Promise<UsageDto> {
    const [entitlements, usage] = await Promise.all([this.getEntitlements(organizationId), this.currentUsage(organizationId)]);
    return {
      entitlements,
      usage: { activeListings: usage.maxActiveListings, teamMembers: usage.maxTeamMembers, leadsThisMonth: usage.monthlyLeads },
    };
  }

  /** Serialises quota-consuming operations for one organization within `tx`. */
  async lock(organizationId: string, tx: Tx): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${organizationId}))`;
  }

  /** Returns whether `increment` more units fit. Caller must hold `lock()`. */
  async hasCapacity(organizationId: string, key: QuotaKey, tx: Tx, increment = 1): Promise<{ ok: boolean; limit: number | null }> {
    const ent = await this.getEntitlements(organizationId, tx);
    const usage = await this.currentUsage(organizationId, tx);
    const limit = ent[key];
    return { ok: limit === null || usage[key] + increment <= limit, limit };
  }

  /** Throws 402 PLAN_LIMIT_REACHED if the quota would be exceeded. Caller must hold `lock()`. */
  async assertCapacity(organizationId: string, key: QuotaKey, tx: Tx, increment = 1): Promise<void> {
    const { ok, limit } = await this.hasCapacity(organizationId, key, tx, increment);
    if (!ok && limit !== null) throw new PlanLimitException(key, limit);
  }
}
