import { describe, expect, it } from 'vitest';

import { formatDate, formatDateTime, isValidIndianPhone, isValidPincode, normalizeIndianMobile10, normalizeIndianPincode6, safeImageUrl } from './utils';
import { existsSync } from 'node:fs';
import path from 'node:path';

// Keep these cases identical to backend/internal/api/validation_test.go.
export const phoneCases = [
  ['9876543210', '9876543210'], ['6123456789', '6123456789'],
  ['+91 98765 43210', '9876543210'], ['91-98765-43210', '9876543210'],
  ['09876543210', '9876543210'], [' 98765-43210 ', '9876543210'],
  ['', ''], ['12345', ''], ['1234567890', ''], ['5123456789', ''],
  ['00919876543210', ''], ['0009876543210', ''], ['+9876543210', ''],
  ['+1 9876543210', ''], ['98765abc43210', ''], ['(98765)43210', ''],
  ['98765432101', ''], ['９８７６５４３２１０', ''],
  ['\u00859876543210\u0085', '9876543210'], ['\ufeff9876543210', ''],
] as const;
export const pincodeCases = [
  ['560001', '560001'], ['560 001', '560001'], [' 560001 ', '560001'],
  ['110001', '110001'], ['', ''], ['56001', ''], ['5600012', ''],
  ['012345', ''], ['560abc001', ''], ['560-001', ''],
  ['\u0085560001\u0085', '560001'], ['\ufeff560001', ''],
] as const;

describe('Indian contact validation', () => {
  it.each(phoneCases)('validates phone %j', (input, normalized) => {
    expect(isValidIndianPhone(input)).toBe(normalized !== '');
    expect(normalizeIndianMobile10(input)).toBe(normalized);
  });
  it.each(pincodeCases)('validates pincode %j', (input, normalized) => {
    expect(isValidPincode(input)).toBe(normalized !== '');
    expect(normalizeIndianPincode6(input)).toBe(normalized);
  });
  it('serves the default image fallback from public', () => {
    expect(existsSync(path.join(process.cwd(), 'public', safeImageUrl()))).toBe(true);
  });
});

describe('date formatting', () => {
  // 19:00 UTC on 1 January is 00:30 on 2 January in India, where every shop is.
  it('shows the Indian calendar day whatever the zone of the device or server', () => {
    expect(formatDate('2026-01-01T19:00:00Z')).toBe('2 Jan 2026');
    expect(formatDateTime('2026-01-01T19:00:00Z')).toMatch(/^2 Jan 2026, 12:30\s?am$/i);
  });

  it('shows a dash for a missing or unreadable date', () => {
    expect(formatDate('')).toBe('-');
    expect(formatDate('not a date')).toBe('-');
    expect(formatDateTime(undefined)).toBe('-');
  });
});
