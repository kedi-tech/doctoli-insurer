import { describe, expect, it } from 'vitest';

import { gnf } from '@doctoli/domain/money';

import { claimRows } from '@/lib/domain/claims';
import { decideClaim, generateReimbursementBatch } from '@/lib/domain/mock-api';
import { InsurerRole } from '@/lib/domain/permissions';
import { scopeState } from '@/lib/domain/scope';
import { seedWorld } from '@/lib/domain/seed';
import { batchRows, nextBatchReference, settlementDue } from '@/lib/domain/settlement';
import type { InsurerState } from '@/lib/domain/types';

const NOW = new Date('2026-11-25T10:00:00Z');
const ADMIN = InsurerRole.ADMIN;
const fresh = (): InsurerState => scopeState(seedWorld(NOW), 'ins-mdc');

/*
 * Due in the seed: Pharmacie Démo du Port, DOC-4403 9 600 + DOC-4405 72 000 =
 * 81 600; the Kaloum cardiology voucher, validated by Jean Claude Kolie at
 * 60 000 x 80 % = 48 000. The Dixinn paediatrics voucher (20 000) is used but
 * undecided, and the issued voucher at Matam is unused: neither is due.
 */
describe('settlementDue', () => {
  it('totals validated claims and validated vouchers per payee, pharmacies first', () => {
    expect(settlementDue(fresh())).toEqual([
      { payeeId: 'est-pha-kaloum', payeeName: 'Pharmacie Démo du Port', payeeKind: 'pharmacie', total: 81_600, claimCount: 2 },
      { payeeId: 'est-hop-kaloum', payeeName: 'Hôpital Démo de Kaloum', payeeKind: 'etablissement', total: 48_000, claimCount: 1 },
    ]);
  });

  it('leaves out a validated claim that has lost its proof of delivery', () => {
    const state = fresh();
    const noProof: InsurerState = {
      ...state,
      claims: state.claims.map((c) => (c.id === 'DOC-4405' ? { ...c, proofOfDelivery: undefined } : c)),
    };
    expect(settlementDue(noProof)[0]).toMatchObject({ payeeId: 'est-pha-kaloum', total: 9_600, claimCount: 1 });
  });
});

describe('nextBatchReference', () => {
  const day = 'BRD-20261125';
  it('starts each day at 001', () => {
    expect(nextBatchReference([], NOW)).toBe(`${day}-001`);
    expect(nextBatchReference([{ reference: 'BRD-20261026-001' }], NOW)).toBe(`${day}-001`);
  });
  it('continues from the highest number of the day, not from the count', () => {
    expect(nextBatchReference([{ reference: `${day}-003` }], NOW)).toBe(`${day}-004`);
    expect(nextBatchReference([{ reference: `${day}-001` }, { reference: `${day}-002` }], NOW)).toBe(`${day}-003`);
  });
});

describe('generateReimbursementBatch for an establishment', () => {
  it('settles the used vouchers of one establishment', () => {
    const state = fresh();
    const r = generateReimbursementBatch(state, 'est-hop-kaloum', ADMIN, { now: NOW, actorName: 'Jean Claude Kolie' });
    if (!r.ok) throw new Error(r.reason);
    expect(r.batch).toEqual({ reference: 'BRD-20261125-001', total: 48_000 });
    expect(r.state.batches.at(-1)).toMatchObject({
      payeeId: 'est-hop-kaloum',
      payeeKind: 'etablissement',
      payeeName: 'Hôpital Démo de Kaloum',
      claimIds: ['bon-MDC-2026-00417-3'],
      total: 48_000,
      generatedBy: 'Jean Claude Kolie',
    });
    expect(r.state.vouchers.find((v) => v.id === 'bon-MDC-2026-00417-3')!.reimbursementBatch).toEqual({
      reference: 'BRD-20261125-001',
      paidAt: NOW,
    });
    expect(claimRows(r.state).find((x) => x.id === 'bon-MDC-2026-00417-3')!.status).toBe('payee');
    expect(settlementDue(r.state).map((d) => d.payeeId)).toEqual(['est-pha-kaloum']);
    // Untouched input.
    expect(state.vouchers.find((v) => v.id === 'bon-MDC-2026-00417-3')!.reimbursementBatch).toBeUndefined();
    expect(generateReimbursementBatch(r.state, 'est-hop-kaloum', ADMIN).ok).toBe(false);
  });

  it('refuses an agent and a payee with nothing due', () => {
    expect(generateReimbursementBatch(fresh(), 'est-hop-kaloum', InsurerRole.AGENT)).toEqual({
      ok: false,
      reason: 'Réservé à l’administrateur assureur.',
    });
    expect(generateReimbursementBatch(fresh(), 'est-cli-matam', ADMIN)).toEqual({
      ok: false,
      reason: 'Aucune réclamation validée à régler.',
    });
  });

  it('gives two batches on the same day two different references', () => {
    const a = generateReimbursementBatch(fresh(), 'est-pha-kaloum', ADMIN, { now: NOW });
    if (!a.ok) throw new Error(a.reason);
    const b = generateReimbursementBatch(a.state, 'est-hop-kaloum', ADMIN, { now: NOW });
    if (!b.ok) throw new Error(b.reason);
    expect([a.batch.reference, b.batch.reference]).toEqual(['BRD-20261125-001', 'BRD-20261125-002']);
    const refs = b.state.batches.map((x) => x.reference);
    expect(new Set(refs).size).toBe(refs.length);
  });
});

/* Fix round 1: the insurer validates before paying, vouchers included. */
describe('deciding an establishment claim (a used voucher)', () => {
  const DIXINN = 'bon-MDC-2026-00417-2';
  const AGENT = InsurerRole.AGENT;

  it('a used, undecided voucher is soumise and not payable', () => {
    const state = fresh();
    expect(claimRows(state).find((r) => r.id === DIXINN)!.status).toBe('soumise');
    expect(generateReimbursementBatch(state, 'est-hop-dixinn', ADMIN)).toEqual({
      ok: false,
      reason: 'Aucune réclamation validée à régler.',
    });
  });

  it('validating it makes it payable, for the full share by default', () => {
    const v = decideClaim(fresh(), DIXINN, { approved: true }, AGENT, { now: NOW, actorName: 'Ansoumane Djiguinee' });
    if (!v.ok) throw new Error(v.reason);
    expect(claimRows(v.state).find((r) => r.id === DIXINN)!.status).toBe('validee');
    expect(settlementDue(v.state).find((d) => d.payeeId === 'est-hop-dixinn')).toMatchObject({ total: 20_000, claimCount: 1 });
    const b = generateReimbursementBatch(v.state, 'est-hop-dixinn', ADMIN, { now: NOW });
    expect(b.ok && b.batch.total).toBe(20_000);
  });

  it('lowering the amount works and raising it is refused', () => {
    const low = decideClaim(fresh(), DIXINN, { approved: true, amount: gnf(15_000) }, AGENT);
    if (!low.ok) throw new Error(low.reason);
    const b = generateReimbursementBatch(low.state, 'est-hop-dixinn', ADMIN, { now: NOW });
    expect(b.ok && b.batch.total).toBe(15_000);
    expect(decideClaim(fresh(), DIXINN, { approved: true, amount: gnf(20_001) }, AGENT)).toEqual({
      ok: false,
      reason: 'Le montant validé ne peut pas dépasser le montant réclamé.',
    });
  });

  it('an issued voucher (emis) has no proof of care and cannot be validated', () => {
    expect(decideClaim(fresh(), 'bon-MDC-2026-00417-1', { approved: true }, AGENT)).toEqual({
      ok: false,
      reason: 'Ce bon n’a pas encore été utilisé : aucune preuve de soins, décision impossible.',
    });
  });

  it('rejects with the same fixed codes, and is then never paid', () => {
    expect(decideClaim(fresh(), DIXINN, { approved: false, rejectionCode: 'droits_inactifs' }, AGENT)).toEqual({
      ok: false,
      reason: 'Motif de rejet inconnu.',
    });
    const r = decideClaim(fresh(), DIXINN, { approved: false, rejectionCode: 'hors_garantie' }, AGENT);
    if (!r.ok) throw new Error(r.reason);
    expect(claimRows(r.state).find((x) => x.id === DIXINN)!.status).toBe('rejetee');
    expect(generateReimbursementBatch(r.state, 'est-hop-dixinn', ADMIN).ok).toBe(false);
    expect(decideClaim(r.state, DIXINN, { approved: true }, AGENT)).toEqual({
      ok: false,
      reason: 'Cette réclamation a déjà été traitée.',
    });
  });

  it('refuses an establishment bordereau whose insurer cannot be named', () => {
    const state = fresh();
    const orphan: InsurerState = { ...state, members: state.members.filter((m) => m.id !== 'mem-MDC-2026-00417') };
    expect(generateReimbursementBatch(orphan, 'est-hop-kaloum', ADMIN)).toEqual({
      ok: false,
      reason: 'Assureur introuvable pour ce bordereau.',
    });
  });
});

describe('batchRows', () => {
  it('lists the history newest first: reference, payee, total, count, paidAt', () => {
    const r = generateReimbursementBatch(fresh(), 'est-hop-kaloum', ADMIN, { now: NOW, actorName: 'Jean Claude Kolie' });
    if (!r.ok) throw new Error(r.reason);
    expect(batchRows(r.state)).toEqual([
      {
        reference: 'BRD-20261125-001',
        payeeName: 'Hôpital Démo de Kaloum',
        payeeKind: 'etablissement',
        total: gnf(48_000),
        claimCount: 1,
        paidAt: NOW,
        generatedBy: 'Jean Claude Kolie',
      },
      {
        reference: 'BRD-20261026-001',
        payeeName: 'Pharmacie Démo du Port',
        payeeKind: 'pharmacie',
        total: gnf(77_600),
        claimCount: 2,
        paidAt: new Date(NOW.getTime() - 30 * 86_400_000),
        generatedBy: 'Jean Claude Kolie',
      },
    ]);
  });
});
