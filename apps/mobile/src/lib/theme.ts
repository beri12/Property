import { colors, radius, shadows, spacing, typography } from '@estatex/ui-tokens';
import type { PropertyType, TransactionType } from '@estatex/shared';

export { colors, radius, shadows, spacing, typography };

export const PROPERTY_TYPE_LABEL: Record<PropertyType, string> = {
  HOUSE: 'House',
  APARTMENT: 'Apartment',
  VILLA: 'Villa',
  CONDOMINIUM: 'Condominium',
  LAND: 'Land',
  COMMERCIAL_BUILDING: 'Commercial',
  OFFICE: 'Office',
  RETAIL: 'Retail',
  WAREHOUSE: 'Warehouse',
};

export const TRANSACTION_LABEL: Record<TransactionType, string> = {
  SALE: 'For sale',
  LONG_TERM_RENT: 'For rent',
  SHORT_TERM_RENT: 'Short stay',
  OFF_PLAN: 'Off-plan',
};

/** Category chips shown on Home/Explore, in display order. */
export const CATEGORY_CHIPS: { label: string; type?: PropertyType }[] = [
  { label: 'All Properties' },
  { label: 'Apartment', type: 'APARTMENT' },
  { label: 'Villa', type: 'VILLA' },
  { label: 'House', type: 'HOUSE' },
  { label: 'Condominium', type: 'CONDOMINIUM' },
  { label: 'Land', type: 'LAND' },
  { label: 'Office', type: 'OFFICE' },
];

/** Bottom padding tab screens need so content clears the floating tab bar. */
export const TAB_BAR_CLEARANCE = 110;
