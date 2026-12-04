import en from '../../../i18n/en.json';
import hu from '../../../i18n/hu.json';
import de from '../../../i18n/de.json';
import italian from '../../../i18n/it.json';
import fr from '../../../i18n/fr.json';
import es from '../../../i18n/es.json';
import { UI_LANGUAGES, UiLanguage } from './ui-language';

type Tree = { [key: string]: string | Tree };

// Add each new language here as well as to UI_LANGUAGES; the first test fails until you do.
const FILES: Record<UiLanguage, Tree> = { en, hu, de, it: italian, fr, es };

/** "header.signIn" -> value, for every leaf of a translation file. */
function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const leaves = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') leaves.set(path, value);
    else flatten(value, path).forEach((leaf, leafPath) => leaves.set(leafPath, leaf));
  }
  return leaves;
}

const placeholders = (text: string) => [...text.matchAll(/{{\s*(\w+)\s*}}/g)].map(match => match[1]).sort();

describe('translation files', () => {
  const english = flatten(en);

  it('exist for every interface language', () => {
    expect(Object.keys(FILES).sort()).toEqual(UI_LANGUAGES.map(language => language.code).sort());
  });

  for (const { code } of UI_LANGUAGES) {
    describe(code, () => {
      const translated = flatten(FILES[code]);

      it('has exactly the keys of en.json', () => {
        expect([...translated.keys()].sort()).toEqual([...english.keys()].sort());
      });

      // Text around a link or bold part is split into ...Before / ...After keys; word order can leave one of them empty
      it('has no empty texts, except text before or after an inline element', () => {
        const isAffix = (key: string) => /(Before|After)$/.test(key);
        expect([...translated].filter(([key, text]) => !text.trim() && !isAffix(key)).map(([key]) => key)).toEqual([]);
      });

      it('keeps the same {{ placeholders }} as English', () => {
        const mismatched = [...english]
          .filter(([key, text]) => translated.has(key) &&
            placeholders(text).join() !== placeholders(translated.get(key)!).join())
          .map(([key]) => key);
        expect(mismatched).toEqual([]);
      });
    });
  }
});
