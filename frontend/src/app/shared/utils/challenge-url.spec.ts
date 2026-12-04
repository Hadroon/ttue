import { challengeLink, challengePath, challengeSegment, challengeSlug, parseChallengeId } from './challenge-url';

// Same list as backend/src/utils/challenge-url.test.ts; both sides must slug identically
const SLUG_EXAMPLES: [string, string][] = [
  ['Fertiliser runoff is polluting our river', 'fertiliser-runoff-is-polluting-our-river'],
  ['  Hello,   World!  ', 'hello-world'],
  ['Árvíztűrő tükörfúrógép', 'arvizturo-tukorfurogep'],
  ['Crème brûlée & Ça va?', 'creme-brulee-ca-va'],
  ['Straße', 'straße'],
  ['Ｆｕｌｌｗｉｄｔｈ ＡＢＣ １２３', 'fullwidth-abc-123'],
  ['ﬁnance', 'finance'],
  ['Привет, мир', 'привет-мир'],
  ['水を守ろう', '水を守ろう'],
  ['COVID-19: 2nd wave', 'covid-19-2nd-wave'],
  ['x² + ½', 'x2-1-2'],
  ['İstanbul', 'istanbul'],
  ['Ölçüm ve Şeffaflık', 'olcum-ve-seffaflık'],
  ['Ελλάδα', 'ελλαδα'],
  ['Tab\tand\nnewline', 'tab-and-newline'],
  ['under_score', 'under-score'],
  ['Ⅻ century', 'xii-century'],
  ['emoji 🌍 test', 'emoji-test'],
  ['---a---', 'a'],
  ['!!!', ''],
  ['', ''],
  ['a'.repeat(70), 'a'.repeat(60)],
  ['a'.repeat(59) + ' b', 'a'.repeat(59)],
  ['𠀀'.repeat(61), '𠀀'.repeat(60)],
];

describe('challenge-url', () => {
  it('slugs every example exactly like the backend', () => {
    for (const [title, slug] of SLUG_EXAMPLES) {
      expect(challengeSlug(title)).withContext(JSON.stringify(title)).toBe(slug);
    }
  });

  it('builds link commands and paths, falling back to the bare id', () => {
    expect(challengeLink(12, 'Fertiliser runoff is polluting our river')).toEqual(['/c', '12-fertiliser-runoff-is-polluting-our-river']);
    expect(challengeLink(12)).toEqual(['/c', '12']);
    expect(challengeSegment(12, '!!!')).toBe('12');
    expect(challengePath(12, 'Clean water')).toBe('/c/12-clean-water');
    expect(challengePath(5, null)).toBe('/c/5');
  });

  it('reads the id from the leading digits of the segment', () => {
    expect(parseChallengeId('12-fertiliser-runoff')).toBe(12);
    expect(parseChallengeId('12')).toBe(12);
    expect(parseChallengeId('12-anything')).toBe(12);
    for (const segment of ['', 'abc', '-12', '0', null, undefined, '99999999999999999999']) {
      expect(parseChallengeId(segment)).withContext(String(segment)).toBeNull();
    }
  });
});
