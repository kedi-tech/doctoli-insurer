import { describe, expect, it } from 'vitest';

import {
  consumptionByCompany,
  dashboardCounts,
  isInNetwork,
  setNetworkMembership,
  topMembers,
} from '@/lib/domain/dashboard';
import { publicOrderId } from '@doctoli/domain/dto';

import { groupAlerts, reviewAlert } from '@/lib/domain/alerts';
import { decideClaim } from '@/lib/domain/mock-api';
import { InsurerRole } from '@/lib/domain/permissions';
import { scopeState } from '@/lib/domain/scope';
import { seedWorld } from '@/lib/domain/seed';
import { fraudSignals } from '@/lib/domain/views';

const NOW = new Date('2026-11-25T10:00:00Z');
const state = scopeState(seedWorld(NOW), 'ins-mdc');

/*
 * Hand-computed from seed.ts with NOW = 2026-11-25T10:00Z (Diaby Ibrahim's
 * claims, Société Minière Démo). Insurer share = floor(total x rate):
 *   Nov: validee  DOC-4403 9 600 + DOC-4405 72 000
 *        soumise  DOC-4416 19 000 + DOC-4418 28 800 + DOC-4419 28 800
 *                 + DOC-4410 41 600 + DOC-4415 41 600 + DOC-4421 152 000
 *        = 81 600 + 311 800 = 393 400 over 8 claims.
 *        DOC-4398 (rejetee, 28 800) and DOC-4423 (a_soumettre) are left out.
 *   Oct: payee DOC-4380 36 000 (16 oct) + DOC-4391 41 600 (21 oct) = 77 600.
 */
describe('consumptionByCompany', () => {
  it('sums validee + payee + soumise per company for the month', () => {
    expect(consumptionByCompany(state, '2026-11')).toEqual([
      { companyId: 'ent-smd', companyName: 'Société Minière Démo', insurerShare: 393_400, claimCount: 8, memberCount: 2 },
    ]);
  });

  it('counts a payee claim in the month it was submitted', () => {
    expect(consumptionByCompany(state, '2026-10')).toEqual([
      { companyId: 'ent-smd', companyName: 'Société Minière Démo', insurerShare: 77_600, claimCount: 2, memberCount: 2 },
    ]);
  });

  it('excludes rejetee claims', () => {
    const nov = consumptionByCompany(state, '2026-11')[0]!;
    expect(nov.insurerShare).toBe(393_400); // would be 422 200 with DOC-4398
  });

  it('returns [] for an empty month', () => {
    expect(consumptionByCompany(state, '2026-03')).toEqual([]);
  });

  it('sorts by insurer share, largest first', () => {
    const bdg = state.members.find((m) => m.id === 'mem-MDC-2026-00533')!;
    const claim = { ...state.claims.find((c) => c.id === 'DOC-4380')!, id: 'DOC-9001' as never, companyId: 'ent-bdg', memberId: bdg.id };
    const more = { ...state, claims: [...state.claims, claim] };
    const out = consumptionByCompany(more, '2026-10');
    expect(out.map((c) => c.companyId)).toEqual(['ent-smd', 'ent-bdg']);
  });
});

describe('topMembers', () => {
  it('ranks members by insurer share with their ceiling used', () => {
    expect(topMembers(state, '2026-11')).toEqual([
      {
        memberId: 'mem-MDC-2026-00417',
        fullName: 'Diaby Ibrahim',
        companyName: 'Société Minière Démo',
        insurerShare: 393_400,
        ceilingUsedPct: 80, // 1 600 000 / 2 000 000
      },
    ]);
  });
  it('is empty on an empty month and honours n', () => {
    expect(topMembers(state, '2026-03')).toEqual([]);
    expect(topMembers(state, '2026-11', 0)).toEqual([]);
  });
});

describe('dashboardCounts', () => {
  /*
   * Amount to settle = what the Bordereaux screen would pay today: Pharmacie
   * Démo du Port 81 600 (DOC-4403 9 600 + DOC-4405 72 000) plus the one
   * validated care voucher, Kaloum 60 000 at 80 % = 48 000: 129 600. The
   * Dixinn voucher (20 000) is used but undecided, so it is not counted.
   * Claims to process: 6 soumise invoices + that undecided voucher = 7.
   */
  it('counts claims to process, alerts and the amount to settle', () => {
    const counts = dashboardCounts(state);
    expect(counts.claimsToProcess).toBe(7);
    expect(counts.amountToSettle).toBe(129_600);
    expect(counts.openAlerts).toBe(fraudSignals(state).length);
    expect(counts.openAlerts).toBe(5);
  });

  it('keeps a reviewed alert reviewed when one of its claims is then decided', () => {
    const id = 'multi_pharmacies:DOC-4410+DOC-4415';
    const reviewed = reviewAlert(state, id, InsurerRole.AGENT, { now: NOW, actorName: 'Ansoumane Djiguinee' });
    if (!reviewed.ok) throw new Error(reviewed.reason);
    const before = dashboardCounts(reviewed.state).openAlerts;
    const decided = decideClaim(reviewed.state, publicOrderId('DOC-4410'), { approved: true }, InsurerRole.AGENT);
    if (!decided.ok) throw new Error(decided.reason);
    expect(groupAlerts(fraudSignals(decided.state), decided.state.alertReviews).reviewed.map((r) => r.id)).toEqual([id]);
    expect(dashboardCounts(decided.state).openAlerts).toBe(before);
    expect(before).toBe(4);
  });

  it('no longer counts a reviewed alert as open', () => {
    const r = reviewAlert(state, 'doublon_ordonnance:DOC-4418+DOC-4419', InsurerRole.AGENT, { now: NOW, actorName: 'Ansoumane Djiguinee' });
    if (!r.ok) throw new Error(r.reason);
    expect(dashboardCounts(r.state).openAlerts).toBe(4);
  });
});

describe('network membership', () => {
  const hop = 'est-hop-dixinn';
  const ctx = { insurerId: 'ins-mdc' };

  it('isInNetwork reads insurerIds', () => {
    const e = state.network.find((n) => n.id === hop)!;
    expect(isInNetwork(e, 'ins-mdc')).toBe(true);
    expect(isInNetwork(e, 'ins-adk')).toBe(false);
  });

  it('refuses an agent', () => {
    const r = setNetworkMembership(state, hop, false, InsurerRole.AGENT, ctx);
    expect(r).toEqual({ ok: false, reason: 'Réservé à l’administrateur assureur.' });
  });

  it('lets an admin remove and re-add, without mutating the input', () => {
    const before = JSON.stringify(state.network);
    const removed = setNetworkMembership(state, hop, false, InsurerRole.ADMIN, ctx);
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(JSON.stringify(state.network)).toBe(before);
    const e = removed.state.network.find((n) => n.id === hop)!;
    expect(isInNetwork(e, 'ins-mdc')).toBe(false);
    const back = setNetworkMembership(removed.state, hop, true, InsurerRole.ADMIN, ctx);
    if (!back.ok) throw new Error('expected ok');
    expect(isInNetwork(back.state.network.find((n) => n.id === hop)!, 'ins-mdc')).toBe(true);
  });

  it('refuses an unknown establishment', () => {
    const r = setNetworkMembership(state, 'est-nope', false, InsurerRole.ADMIN, ctx);
    expect(r.ok).toBe(false);
  });
});
