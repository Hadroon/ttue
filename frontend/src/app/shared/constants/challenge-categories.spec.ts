import { CHALLENGE_CATEGORIES, categoryToDomainSlug, isOtherCategory } from './challenge-categories';

describe('challenge categories', () => {
  // Same expectations as mapCategoryToDomainSlug in backend/src/services/reputation.ts
  const expected: Record<string, string> = {
    Economy: 'resource-economy',
    Education: 'open-science',
    Environment: 'climate-ecology',
    Health: 'open-science',
    Housing: 'resource-economy',
    Infrastructure: 'resource-economy',
    Technology: 'algorithmic-governance',
    Other: 'general-civic'
  };

  it('lists exactly the mapped categories with Other last', () => {
    expect([...CHALLENGE_CATEGORIES]).toEqual(Object.keys(expected));
    expect(CHALLENGE_CATEGORIES[CHALLENGE_CATEGORIES.length - 1]).toBe('Other');
  });

  it('maps every category to its civic domain like the backend', () => {
    for (const category of CHALLENGE_CATEGORIES) {
      expect(categoryToDomainSlug(category)).withContext(category).toBe(expected[category]);
    }
  });

  it('ignores case and surrounding whitespace, falling back to general-civic', () => {
    expect(categoryToDomainSlug('  hOuSiNg ')).toBe('resource-economy');
    expect(categoryToDomainSlug('Social')).toBe('general-civic');
    expect(categoryToDomainSlug('')).toBe('general-civic');
  });

  it('treats Other and empty categories as uncategorised', () => {
    expect(isOtherCategory('Other')).toBeTrue();
    expect(isOtherCategory(' other ')).toBeTrue();
    expect(isOtherCategory('')).toBeTrue();
    expect(isOtherCategory('Health')).toBeFalse();
  });
});
