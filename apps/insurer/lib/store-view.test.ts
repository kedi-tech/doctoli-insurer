/**
 * Ruling A: what the store context hands to screens. `buildStoreView` is the
 * pure half of lib/store.tsx; every value it returns is walked for the two
 * keys the insurer must never see.
 */

import { describe, expect, it } from 'vitest';

import { publicOrderId } from '@doctoli/domain/dto';

import { reviewAlert } from '@/lib/domain/alerts';
import { decideAuthorisation, decideClaim, generateReimbursementBatch } from '@/lib/domain/mock-api';
import { InsurerRole } from '@/lib/domain/permissions';
import { scopeState } from '@/lib/domain/scope';
import { seedWorld } from '@/lib/domain/seed';
import type { InsurerState } from '@/lib/domain/types';
import { buildStoreView } from '@/lib/store-view';

const NOW = new Date('2026-11-25T10:00:00Z');
const ADMIN = InsurerRole.ADMIN;
const fresh = (): InsurerState => scopeState(seedWorld(NOW), 'ins-mdc');

function forbiddenKeys(value: unknown, path = '$', seen = new Set<unknown>()): string[] {
  if (value === null || typeof value !== 'object' || value instanceof Date || seen.has(value)) return [];
  seen.add(value);
  const found: string[] = [];
  for (const key of Object.keys(value)) {
    if (key === 'patientPhone' || key === 'deliveryAddress') found.push(`${path}.${key}`);
    found.push(...forbiddenKeys((value as Record<string, unknown>)[key], `${path}.${key}`, seen));
  }
  return found;
}

describe('buildStoreView', () => {
  it('the scoped state does hold the forbidden keys (so the test means something)', () => {
    expect(forbiddenKeys(fresh()).length).toBeGreaterThan(0);
  });

  it('exposes no value carrying patientPhone or deliveryAddress', () => {
    const view = buildStoreView(fresh(), NOW);
    expect(Object.keys(view).length).toBeGreaterThan(5);
    expect(forbiddenKeys(view)).toEqual([]);
  });

  it('stays clean after every kind of write', () => {
    let state = fresh();
    const steps = [
      (s: InsurerState) => decideClaim(s, publicOrderId('DOC-4410'), { approved: true }, ADMIN),
      (s: InsurerState) => decideClaim(s, publicOrderId('DOC-4419'), { approved: false, rejectionCode: 'doublon' }, ADMIN),
      (s: InsurerState) => decideAuthorisation(s, publicOrderId('DOC-4423'), 'l2', { approved: false, reason: 'Non justifié' }, ADMIN),
      (s: InsurerState) => generateReimbursementBatch(s, 'est-pha-kaloum', ADMIN),
      (s: InsurerState) => generateReimbursementBatch(s, 'est-hop-kaloum', ADMIN),
      (s: InsurerState) => reviewAlert(s, 'multi_pharmacies:DOC-4410+DOC-4415', ADMIN, { actorName: 'Jean Claude Kolie' }),
    ];
    for (const step of steps) {
      const r = step(state);
      if (!r.ok) throw new Error(r.reason);
      state = r.state;
      expect(forbiddenKeys(buildStoreView(state, NOW))).toEqual([]);
    }
  });

  it('never exposes raw claim records', () => {
    const view = buildStoreView(fresh(), NOW) as Record<string, unknown>;
    expect('claimRecords' in view).toBe(false);
    expect('claims' in view).toBe(true);
  });

  it('carries the aggregates the dashboard, companies and network screens need', () => {
    const view = buildStoreView(fresh(), NOW);
    expect(view.dashboard.amountToSettle).toBe(129_600);
    expect(view.consumptionByMonth['2026-11']![0]!.insurerShare).toBe(393_400);
    expect(view.topMembersByMonth['2026-10']![0]!.insurerShare).toBe(77_600);
    expect(view.consumptionByMonth['2026-03']).toBeUndefined();
    expect(view.volumesByEstablishment['est-pha-kaloum']).toEqual({ count: 5, share: 200_800 });
    expect(view.volumesByEstablishment['est-hop-kaloum']).toEqual({ count: 1, share: 48_000 });
  });
});
