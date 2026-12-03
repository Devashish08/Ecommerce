import { describe, expect, it } from 'vitest';
import account from '../../messages/en/account.json';
import admin from '../../messages/en/admin.json';
import common from '../../messages/en/common.json';
import commonHi from '../../messages/hi/common.json';
import commonKn from '../../messages/kn/common.json';
import storefront from '../../messages/en/storefront.json';
import { loadMessages } from './messages';

type Tree = { [key: string]: string | Tree };

function keyPaths(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [`${prefix}${key}`] : keyPaths(value, `${prefix}${key}.`));
}

describe('message files', () => {
  // The other three files have this check beside the pages that use them.
  it.each([['hi', commonHi], ['kn', commonKn]] as const)('%s has every shared text of English', (_locale, file) => {
    expect(keyPaths(file as Tree).sort()).toEqual(keyPaths(common as Tree).sort());
  });

  it('gives each namespace to exactly one file, so no file can hide a text of another', () => {
    const names = [common, storefront, account, admin].flatMap((file) => Object.keys(file));
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(['hi', 'kn'] as const)('loads %s with every English namespace present', async (locale) => {
    const [messages, english] = await Promise.all([loadMessages(locale), loadMessages('en')]);
    expect(Object.keys(messages).sort()).toEqual(Object.keys(english).sort());
    expect(messages.Language).not.toEqual({});
  });
});
