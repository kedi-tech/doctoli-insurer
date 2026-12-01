import { describe, expect, it } from 'vitest';

import { scopeState } from '@/lib/domain/scope';
import { seedWorld } from '@/lib/domain/seed';

const NOW = new Date('2026-11-25T10:00:00Z');

describe('scopeState', () => {
  const world = seedWorld(NOW);
  const mdc = scopeState(world, 'ins-mdc');

  it('the world really holds another insurer’s records (so the test means something)', () => {
    expect(world.claims.some((c) => c.insurerId === 'ins-adk')).toBe(true);
    expect(world.members.some((m) => m.insurerId === 'ins-adk')).toBe(true);
    expect(world.vouchers.some((v) => v.memberId === 'mem-ADK-2026-00128')).toBe(true);
    expect(world.companies.some((c) => c.insurerId === 'ins-adk')).toBe(true);
  });

  it('never returns an ins-adk claim or member', () => {
    expect(mdc.claims.length).toBeGreaterThan(0);
    expect(mdc.claims.every((c) => c.insurerId === 'ins-mdc')).toBe(true);
    expect(mdc.claims.map((c) => c.id)).not.toContain('DOC-4412');
    expect(mdc.members.every((m) => m.insurerId === 'ins-mdc')).toBe(true);
    expect(mdc.members.map((m) => m.id)).not.toContain('mem-ADK-2026-00128');
  });

  it('keeps Sekou Keita’s own Mutuelle enrolment but not his Assurance Démo Kaloum file', () => {
    const keita = mdc.members.filter((m) => m.beneficiaries[0]!.fullName === 'Sekou Keita');
    expect(keita.map((m) => m.id)).toEqual(['mem-MDC-2026-00561']);
  });

  it('scopes vouchers, companies, network and bordereaux too', () => {
    const memberIds = new Set(mdc.members.map((m) => m.id));
    expect(mdc.vouchers).toHaveLength(3);
    expect(mdc.vouchers.every((v) => memberIds.has(v.memberId))).toBe(true);
    expect(mdc.companies.map((c) => c.id).sort()).toEqual(['ent-bdg', 'ent-smd']);
    expect(mdc.network.every((e) => e.insurerIds.includes('ins-mdc'))).toBe(true);
    expect(mdc.network.map((e) => e.id)).not.toContain('est-pha-ratoma');
    expect(mdc.batches.every((b) => b.insurerId === 'ins-mdc')).toBe(true);
  });

  it('gives an unknown insurer nothing at all', () => {
    const none = scopeState(world, 'ins-inconnu');
    expect(Object.values(none).every((list) => list.length === 0)).toBe(true);
  });
});
