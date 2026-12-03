import { describe, expect, it } from 'vitest';
import en from '../../../../messages/en/admin.json';
import hi from '../../../../messages/hi/admin.json';
import kn from '../../../../messages/kn/admin.json';

type Tree = { [key: string]: string | Tree };

// Flattens a message tree into "Namespace.group.key" paths with their texts.
function flatten(tree: Tree, prefix = ''): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((flat, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string' ? { ...flat, [path]: value } : { ...flat, ...flatten(value, path) };
  }, {});
}

// An ICU argument opens as "{name}" or "{name, plural, ...}". Plural branches
// start with "#" or text that is not followed by a comma, so they never match.
function argumentNames(message: string): string[] {
  return [...new Set([...message.matchAll(/\{\s*([A-Za-z_]\w*)\s*[,}]/g)].map((match) => match[1]))].sort();
}

// A rich-text tag such as <b>…</b> or <link>…</link>; each one needs its own handler in code.
function tagNames(message: string): string[] {
  return [...new Set([...message.matchAll(/<\/?([A-Za-z][\w-]*)\s*\/?>/g)].map((match) => match[1]))].sort();
}

const english = flatten(en as Tree);
const translations = { hi: flatten(hi as Tree), kn: flatten(kn as Tree) };

describe('admin message files', () => {
  it.each(['hi', 'kn'] as const)('%s has exactly the key paths of English', (locale) => {
    expect(Object.keys(translations[locale]).sort()).toEqual(Object.keys(english).sort());
  });

  it.each(['hi', 'kn'] as const)('%s has no empty value', (locale) => {
    const empty = Object.entries(translations[locale]).filter(([, text]) => text.trim() === '');
    expect(empty).toEqual([]);
  });

  it.each(['hi', 'kn'] as const)('%s keeps every ICU argument of the English message', (locale) => {
    const missing = Object.entries(english).flatMap(([path, text]) => {
      const translated = argumentNames(translations[locale][path] ?? '');
      return argumentNames(text)
        .filter((name) => !translated.includes(name))
        .map((name) => `${path}: {${name}}`);
    });
    expect(missing).toEqual([]);
  });

  it.each(['hi', 'kn'] as const)('%s keeps every rich-text tag of the English message', (locale) => {
    const missing = Object.entries(english).flatMap(([path, text]) => {
      const translated = tagNames(translations[locale][path] ?? '');
      return tagNames(text)
        .filter((name) => !translated.includes(name))
        .map((name) => `${path}: <${name}>`);
    });
    expect(missing).toEqual([]);
  });
});
