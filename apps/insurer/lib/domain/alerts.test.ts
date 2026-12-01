import { describe, expect, it } from 'vitest';

import { fraudLabel } from '@doctoli/domain/fraud';

import { groupAlerts, reviewAlert, signalId } from '@/lib/domain/alerts';
import { InsurerRole } from '@/lib/domain/permissions';
import { scopeState } from '@/lib/domain/scope';
import { seedWorld } from '@/lib/domain/seed';
import type { InsurerState } from '@/lib/domain/types';
import { fraudSignals } from '@/lib/domain/views';

const NOW = new Date('2026-11-25T10:00:00Z');
const fresh = (): InsurerState => scopeState(seedWorld(NOW), 'ins-mdc');
const MULTI = 'multi_pharmacies:DOC-4410+DOC-4415';

describe('signalId', () => {
  it('is the kind plus the sorted claim ids, whatever their order', () => {
    expect(signalId({ kind: 'multi_pharmacies', claimIds: ['DOC-4415', 'DOC-4410'] })).toBe(MULTI);
    expect(signalId({ kind: 'multi_pharmacies', claimIds: ['DOC-4410', 'DOC-4415'] })).toBe(MULTI);
  });
  it('differs by kind for the same claims', () => {
    expect(signalId({ kind: 'plafond_depasse', claimIds: ['DOC-4421'] })).not.toBe(
      signalId({ kind: 'ecart_position', claimIds: ['DOC-4421'] }),
    );
  });
});

describe('groupAlerts', () => {
  const state = fresh();
  const signals = fraudSignals(state);

  it('groups open signals by kind, in the shared order, with label and count', () => {
    const { open, reviewed } = groupAlerts(signals, []);
    expect(reviewed).toEqual([]);
    expect(open.map((g) => [g.kind, g.count])).toEqual([
      ['doublon_ordonnance', 1],
      ['multi_pharmacies', 1],
      ['plafond_depasse', 1],
      ['ecart_position', 1],
      ['frequence_anormale', 1],
    ]);
    expect(open.map((g) => g.label)).toEqual(open.map((g) => fraudLabel(g.kind)));
    expect(open.find((g) => g.kind === 'multi_pharmacies')!.signals).toEqual([
      { id: MULTI, kind: 'multi_pharmacies', claimIds: ['DOC-4410', 'DOC-4415'], memberId: 'mem-MDC-2026-00417' },
    ]);
  });

  it('counts several signals of one kind in one group', () => {
    const extra = { kind: 'ecart_position' as const, claimIds: ['DOC-9999'], memberId: 'mem-x' };
    const { open } = groupAlerts([...signals, extra], []);
    expect(open.find((g) => g.kind === 'ecart_position')!.count).toBe(2);
  });

  it('moves a reviewed signal to the reviewed list, with who and when', () => {
    const review = { signalId: MULTI, kind: 'multi_pharmacies' as const, claimIds: ['DOC-4410', 'DOC-4415'], reviewedBy: 'Ansoumane Djiguinee', reviewedAt: NOW };
    const { open, reviewed } = groupAlerts(signals, [review]);
    expect(open.map((g) => g.kind)).not.toContain('multi_pharmacies');
    expect(reviewed).toEqual([
      {
        id: MULTI,
        kind: 'multi_pharmacies',
        label: fraudLabel('multi_pharmacies'),
        claimIds: ['DOC-4410', 'DOC-4415'],
        memberId: 'mem-MDC-2026-00417',
        reviewedBy: 'Ansoumane Djiguinee',
        reviewedAt: NOW,
      },
    ]);
  });

  it('ignores a review whose signal no longer fires', () => {
    const stale = { signalId: 'ecart_position:DOC-0001', kind: 'ecart_position' as const, claimIds: ['DOC-0001'], reviewedBy: 'X', reviewedAt: NOW };
    expect(groupAlerts(signals, [stale]).reviewed).toEqual([]);
  });
});

describe('reviewAlert', () => {
  it('records the reviewer and the time, without mutating the input', () => {
    const state = fresh();
    const r = reviewAlert(state, MULTI, InsurerRole.AGENT, { now: NOW, actorName: 'Ansoumane Djiguinee' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.alertReviews).toEqual([
      { signalId: MULTI, kind: 'multi_pharmacies', claimIds: ['DOC-4410', 'DOC-4415'], reviewedBy: 'Ansoumane Djiguinee', reviewedAt: NOW },
    ]);
    expect(state.alertReviews).toEqual([]);
    // Claims are untouched: reviewing is not deciding.
    expect(r.state.claims).toBe(state.claims);
  });

  it('is open to both roles', () => {
    expect(reviewAlert(fresh(), MULTI, InsurerRole.ADMIN, { now: NOW, actorName: 'Jean Claude Kolie' }).ok).toBe(true);
  });

  it('refuses an unknown signal, a second review and an unknown role', () => {
    expect(reviewAlert(fresh(), 'ecart_position:DOC-0001', InsurerRole.AGENT)).toEqual({ ok: false, reason: 'Alerte introuvable.' });
    const once = reviewAlert(fresh(), MULTI, InsurerRole.AGENT);
    if (!once.ok) throw new Error(once.reason);
    expect(reviewAlert(once.state, MULTI, InsurerRole.ADMIN)).toEqual({ ok: false, reason: 'Cette alerte a déjà été examinée.' });
    expect(reviewAlert(fresh(), MULTI, 'x' as InsurerRole).ok).toBe(false);
  });
});
