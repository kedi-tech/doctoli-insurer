import { describe, expect, it } from 'vitest';

import {
  canDecide,
  canManageNetwork,
  canSettle,
  canVerifyRights,
  InsurerRole,
  roleLabel,
} from '@/lib/domain/permissions';

const ADMIN_ONLY = 'Réservé à l’administrateur assureur.';

describe('insurer permissions', () => {
  it('lets both roles decide claims and verify rights', () => {
    for (const role of [InsurerRole.AGENT, InsurerRole.ADMIN]) {
      expect(canDecide(role)).toEqual({ allowed: true });
      expect(canVerifyRights(role)).toEqual({ allowed: true });
    }
  });

  it('keeps settlement and network management for the administrator', () => {
    expect(canSettle(InsurerRole.ADMIN)).toEqual({ allowed: true });
    expect(canManageNetwork(InsurerRole.ADMIN)).toEqual({ allowed: true });
    expect(canSettle(InsurerRole.AGENT)).toEqual({ allowed: false, reason: ADMIN_ONLY });
    expect(canManageNetwork(InsurerRole.AGENT)).toEqual({ allowed: false, reason: ADMIN_ONLY });
  });

  it('refuses everything to a role it does not know', () => {
    const unknown = 'gestionnaire' as InsurerRole;
    for (const check of [canDecide, canSettle, canManageNetwork, canVerifyRights]) {
      const result = check(unknown);
      expect(result.allowed).toBe(false);
      if (!result.allowed) expect(result.reason).toMatch(/rôle/i);
    }
  });

  it('labels the roles in French', () => {
    expect(roleLabel(InsurerRole.AGENT)).toBe('Agent de sinistres');
    expect(roleLabel(InsurerRole.ADMIN)).toBe('Administrateur assureur');
  });
});
