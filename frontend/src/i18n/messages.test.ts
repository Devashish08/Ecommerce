import { describe, expect, it } from 'vitest';
import account from '../../messages/en/account.json';
import admin from '../../messages/en/admin.json';
import common from '../../messages/en/common.json';
import storefront from '../../messages/en/storefront.json';
import { loadMessages } from './messages';

describe('message files', () => {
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
