import { describe, expect, it } from 'vitest';
import en from '../../../../messages/en/storefront.json';
import hi from '../../../../messages/hi/storefront.json';
import kn from '../../../../messages/kn/storefront.json';

type MessageTree = { [key: string]: string | MessageTree };

// Every text of the tree with the path of its key, for example "Cart.itemsInCart".
function texts(tree: MessageTree, prefix = ''): Map<string, string> {
  const found = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') found.set(path, value);
    else for (const [nested, text] of texts(value, path)) found.set(nested, text);
  }
  return found;
}

// The names a translator must keep: ICU arguments such as {count} or
// {total, plural, ...}, and the tags of rich texts such as <terms>.
function placeholders(message: string): string[] {
  const names = new Set<string>();
  for (const match of message.matchAll(/\{\s*([A-Za-z_]\w*)\s*[,}]/g)) names.add(match[1]);
  for (const match of message.matchAll(/<([A-Za-z_]\w*)>/g)) names.add(match[1]);
  return [...names].sort();
}

const english = texts(en);
const translated = { hi: texts(hi), kn: texts(kn) } as const;

describe('storefront messages', () => {
  it.each(['hi', 'kn'] as const)('%s has exactly the key paths of English', (locale) => {
    expect([...translated[locale].keys()].sort()).toEqual([...english.keys()].sort());
  });

  it.each(['hi', 'kn'] as const)('%s has no empty text', (locale) => {
    const empty = [...translated[locale]].filter(([, text]) => text.trim() === '').map(([path]) => path);
    expect(empty).toEqual([]);
  });

  it.each(['hi', 'kn'] as const)('%s keeps every argument and tag of the English text', (locale) => {
    const missing: string[] = [];
    for (const [path, text] of english) {
      const translatedText = translated[locale].get(path) ?? '';
      const used = placeholders(translatedText);
      for (const name of placeholders(text)) {
        if (!used.includes(name)) missing.push(`${path}: {${name}}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('finds the arguments of plurals and tags', () => {
    expect(placeholders('{count, plural, one {# item} other {# items}} in {shop}')).toEqual(['count', 'shop']);
    expect(placeholders('I agree to the <terms>terms</terms>')).toEqual(['terms']);
  });
});
