/**
 * Subscription entitlements. Plans themselves (prices per currency, trial
 * days) live in the database (`SubscriptionPlan`) so they can be changed by
 * admins; entitlement keys are defined here so code can reference them safely.
 * `null` means unlimited.
 */
export const EntitlementKey = {
  MAX_ACTIVE_LISTINGS: 'maxActiveListings',
  MAX_TEAM_MEMBERS: 'maxTeamMembers',
  MAX_BRANCHES: 'maxBranches',
  MAX_PROJECTS: 'maxProjects',
  MAX_UNITS: 'maxUnits',
  MONTHLY_LEADS: 'monthlyLeads',
  STORAGE_MB: 'storageMb',
  FEATURED_CREDITS_MONTHLY: 'featuredCreditsMonthly',
  ADVANCED_ANALYTICS: 'advancedAnalytics',
  API_ACCESS: 'apiAccess',
} as const;
export type EntitlementKey = (typeof EntitlementKey)[keyof typeof EntitlementKey];

export interface Entitlements {
  maxActiveListings: number | null;
  maxTeamMembers: number | null;
  maxBranches: number | null;
  maxProjects: number | null;
  maxUnits: number | null;
  monthlyLeads: number | null;
  storageMb: number | null;
  featuredCreditsMonthly: number;
  advancedAnalytics: boolean;
  apiAccess: boolean;
}

export type QuotaKey = Exclude<EntitlementKey, 'advancedAnalytics' | 'apiAccess' | 'featuredCreditsMonthly'>;

export const PlanCode = {
  FREE: 'FREE',
  STARTER: 'STARTER',
  PROFESSIONAL: 'PROFESSIONAL',
  BUSINESS: 'BUSINESS',
  ENTERPRISE: 'ENTERPRISE',
} as const;
export type PlanCode = (typeof PlanCode)[keyof typeof PlanCode];

/** Default entitlements used by the seed script and as the no-subscription fallback. */
export const DEFAULT_PLAN_ENTITLEMENTS: Record<PlanCode, Entitlements> = {
  FREE: {
    maxActiveListings: 2,
    maxTeamMembers: 1,
    maxBranches: 1,
    maxProjects: 0,
    maxUnits: 0,
    monthlyLeads: 20,
    storageMb: 200,
    featuredCreditsMonthly: 0,
    advancedAnalytics: false,
    apiAccess: false,
  },
  STARTER: {
    maxActiveListings: 10,
    maxTeamMembers: 2,
    maxBranches: 1,
    maxProjects: 1,
    maxUnits: 50,
    monthlyLeads: 100,
    storageMb: 2_000,
    featuredCreditsMonthly: 0,
    advancedAnalytics: false,
    apiAccess: false,
  },
  PROFESSIONAL: {
    maxActiveListings: 50,
    maxTeamMembers: 10,
    maxBranches: 2,
    maxProjects: 5,
    maxUnits: 500,
    monthlyLeads: 1_000,
    storageMb: 20_000,
    featuredCreditsMonthly: 5,
    advancedAnalytics: true,
    apiAccess: false,
  },
  BUSINESS: {
    maxActiveListings: 250,
    maxTeamMembers: 50,
    maxBranches: 10,
    maxProjects: 25,
    maxUnits: 5_000,
    monthlyLeads: 10_000,
    storageMb: 100_000,
    featuredCreditsMonthly: 25,
    advancedAnalytics: true,
    apiAccess: false,
  },
  ENTERPRISE: {
    maxActiveListings: null,
    maxTeamMembers: null,
    maxBranches: null,
    maxProjects: null,
    maxUnits: null,
    monthlyLeads: null,
    storageMb: null,
    featuredCreditsMonthly: 100,
    advancedAnalytics: true,
    apiAccess: true,
  },
};
