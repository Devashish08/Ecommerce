import { describe, expect, it } from 'vitest';
import { safeRedirectPath } from './redirect';

describe('safeRedirectPath', () => {
  it('allows same-app paths with query and hash', () => {
    expect(safeRedirectPath('/green-grocery/checkout?step=shipping#top')).toBe('/green-grocery/checkout?step=shipping#top');
  });

  it('falls back for empty or relative paths', () => {
    expect(safeRedirectPath(null)).toBe('/');
    expect(safeRedirectPath('')).toBe('/');
    expect(safeRedirectPath('admin')).toBe('/');
  });

  it('falls back for external or protocol-relative URLs', () => {
    expect(safeRedirectPath('https://example.com/account')).toBe('/');
    expect(safeRedirectPath('//example.com/account')).toBe('/');
    expect(safeRedirectPath('javascript:alert(1)')).toBe('/');
  });

  it('falls back for backslash redirects', () => {
    expect(safeRedirectPath('/\\example.com')).toBe('/');
  });
});
