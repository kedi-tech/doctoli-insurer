import { describe, expect, it } from 'vitest';

import { formatDate, formatDateTime } from '@/lib/format';

describe('formatDateTime', () => {
  it('is dd/mm/yyyy HH:mm in UTC', () => {
    expect(formatDateTime(new Date('2026-11-20T08:05:00Z'))).toBe('20/11/2026 08:05');
    expect(formatDateTime(new Date('2026-01-02T23:59:59Z'))).toBe('02/01/2026 23:59');
  });
  it('agrees with formatDate on the day', () => {
    const d = new Date('2026-11-24T22:00:00Z');
    expect(formatDateTime(d).startsWith(formatDate(d))).toBe(true);
  });
});
