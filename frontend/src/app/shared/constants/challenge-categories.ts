export const OTHER_CATEGORY = 'Other';
export const GENERAL_CIVIC_DOMAIN_SLUG = 'general-civic';

// The categories known to the backend's domain mapping, with the catch-all last.
// The backend accepts only these (CHALLENGE_CATEGORIES in backend/src/utils/challenge-fields.ts); keep both in sync.
export const CHALLENGE_CATEGORIES: readonly string[] = [
  'Economy',
  'Education',
  'Environment',
  'Health',
  'Housing',
  'Infrastructure',
  'Technology',
  OTHER_CATEGORY
];

// Mirrors mapCategoryToDomainSlug in backend/src/services/reputation.ts; keep both in sync.
export function categoryToDomainSlug(category: string): string {
  switch (category.trim().toLowerCase()) {
    case 'environment':
      return 'climate-ecology';
    case 'economy':
    case 'housing':
    case 'infrastructure':
      return 'resource-economy';
    case 'technology':
      return 'algorithmic-governance';
    case 'education':
    case 'health':
      return 'open-science';
    default:
      return GENERAL_CIVIC_DOMAIN_SLUG;
  }
}

export function isOtherCategory(category: string | null | undefined): boolean {
  return !category?.trim() || category.trim().toLowerCase() === OTHER_CATEGORY.toLowerCase();
}
