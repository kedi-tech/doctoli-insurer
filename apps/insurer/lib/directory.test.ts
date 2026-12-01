import { describe, expect, it } from 'vitest';

import { findStaffByPhone, STAFF } from '@/lib/directory';

describe('findStaffByPhone (staff-only sign-in)', () => {
  it('finds a registered staff member by their number', () => {
    expect(findStaffByPhone('622331100')?.name).toBe('Ansoumane Djiguinee');
    expect(findStaffByPhone('655442211')?.role).toBe(STAFF[1]!.role);
  });

  it('refuses numbers that belong to no staff account', () => {
    // A member's phone (Diaby Ibrahim in the claims seed), another member's,
    // a pharmacy counter's and a number nobody holds.
    for (const phone of ['621417000', '620128000', '622000417', '600000000']) {
      expect(findStaffByPhone(phone)).toBeUndefined();
    }
  });

  it('refuses an empty or partial number rather than matching a prefix', () => {
    expect(findStaffByPhone('')).toBeUndefined();
    expect(findStaffByPhone('6223311')).toBeUndefined();
    expect(findStaffByPhone('6223311000')).toBeUndefined();
  });
});
