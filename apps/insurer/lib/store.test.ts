/**
 * The store's contract: the pure mock API it wraps (lib/domain/mock-api.ts and
 * lib/domain/views.ts), run over the seeded, scoped state. The React provider
 * itself is not loaded.
 */

import { describe, expect, it } from 'vitest';

import { publicOrderId } from '@doctoli/domain/dto';
import { gnf } from '@doctoli/domain/money';

import {
  decideAuthorisation,
  decideClaim,
  generateReimbursementBatch,
  verifyEnrolment,
} from '@/lib/domain/mock-api';
import { InsurerRole } from '@/lib/domain/permissions';
import { scopeState } from '@/lib/domain/scope';
import { seedWorld } from '@/lib/domain/seed';
import type { InsurerState } from '@/lib/domain/types';
import { fraudSignals, listClaims, listPendingAuthorisations } from '@/lib/domain/views';

const NOW = new Date('2026-11-25T10:00:00Z');
const AGENT = InsurerRole.AGENT;
const ADMIN = InsurerRole.ADMIN;
const id = publicOrderId;

function fresh(): InsurerState {
  return scopeState(seedWorld(NOW), 'ins-mdc');
}

function claim(state: InsurerState, claimId: string) {
  const found = listClaims(state).find((c) => c.id === claimId);
  if (!found) throw new Error(`no claim ${claimId}`);
  return found;
}

function expectRefused(result: { ok: boolean; reason?: string }, reason: string | RegExp) {
  expect(result.ok).toBe(false);
  if (typeof reason === 'string') expect(result.reason).toBe(reason);
  else expect(result.reason).toMatch(reason);
}

/* ------------------------------------------------------------------- seed */

describe('seed', () => {
  const state = fresh();

  it('holds at least 8 pharmacy invoices and 3 care vouchers for the insurer', () => {
    expect(listClaims(state).length).toBeGreaterThanOrEqual(8);
    expect(state.vouchers).toHaveLength(3);
  });

  it('spreads the claims over every status', () => {
    const statuses = new Set(listClaims(state).map((c) => c.claimStatus));
    expect([...statuses].sort()).toEqual(['a_soumettre', 'payee', 'rejetee', 'soumise', 'validee']);
  });

  it('filters by status', () => {
    expect(listClaims(state, 'validee').map((c) => c.id).sort()).toEqual(['DOC-4403', 'DOC-4405']);
  });

  it('raises every fraud kind on the claims built for it', () => {
    const byKind = Object.fromEntries(fraudSignals(state).map((s) => [s.kind, s.claimIds]));
    expect(byKind.multi_pharmacies).toEqual(['DOC-4410', 'DOC-4415']);
    expect(byKind.doublon_ordonnance).toEqual(['DOC-4418', 'DOC-4419']);
    expect(byKind.plafond_depasse).toEqual(['DOC-4421']);
    expect(byKind.ecart_position).toEqual(['DOC-4416']);
    // Ruling C: one cluster of four claims in seven days, not every recent claim.
    expect(byKind.frequence_anormale).toEqual(['DOC-4410', 'DOC-4415', 'DOC-4418', 'DOC-4419']);
    expect(fraudSignals(state).filter((s) => s.kind === 'frequence_anormale')).toHaveLength(1);
    expect(claim(state, 'DOC-4416').proofOfDelivery?.locationVariance).toEqual({ metres: 820 });
  });

  it('never rejects a flagged claim on its own: the flagged ones are still awaiting a decision', () => {
    const flagged = new Set(fraudSignals(state).flatMap((s) => s.claimIds));
    for (const c of listClaims(state).filter((c) => ['DOC-4410', 'DOC-4415', 'DOC-4418', 'DOC-4419', 'DOC-4421', 'DOC-4416'].includes(c.id))) {
      expect(flagged.has(c.id)).toBe(true);
      expect(c.claimStatus).toBe('soumise');
    }
  });
});

/* ------------------------------------------------------------ decideClaim */

describe('decideClaim', () => {
  it('refuses to validate more than was claimed', () => {
    const state = fresh();
    const claimed = claim(state, 'DOC-4410').amountClaimed;
    expectRefused(
      decideClaim(state, id('DOC-4410'), { approved: true, amount: gnf(claimed + 1) }, AGENT),
      'Le montant validé ne peut pas dépasser le montant réclamé.',
    );
  });

  it('validates a submitted claim, for the full amount by default', () => {
    const state = fresh();
    const result = decideClaim(state, id('DOC-4410'), { approved: true }, AGENT, { now: NOW, actorName: 'Ansoumane Djiguinee' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.claim.claimStatus).toBe('validee');
    expect(result.claim.amountApproved).toBe(result.claim.amountClaimed);
    expect(result.claim.decidedBy).toBe('Ansoumane Djiguinee');
    expect(claim(result.state, 'DOC-4410').claimStatus).toBe('validee');
    // Immutable: the previous state is untouched.
    expect(claim(state, 'DOC-4410').claimStatus).toBe('soumise');
  });

  it('validates a lower amount when asked', () => {
    const result = decideClaim(fresh(), id('DOC-4410'), { approved: true, amount: gnf(30_000) }, ADMIN);
    expect(result.ok && result.claim.amountApproved).toBe(30_000);
  });

  it('requires a rejection code to reject', () => {
    expectRefused(
      decideClaim(fresh(), id('DOC-4418'), { approved: false }, AGENT),
      'Un motif de rejet est obligatoire.',
    );
    expectRefused(
      decideClaim(fresh(), id('DOC-4418'), { approved: false, rejectionCode: 'n_importe' }, AGENT),
      'Motif de rejet inconnu.',
    );
  });

  it('rejects with a code', () => {
    const result = decideClaim(fresh(), id('DOC-4419'), { approved: false, rejectionCode: 'doublon' }, AGENT);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.claim.claimStatus).toBe('rejetee');
    expect(result.claim.rejectionCode).toBe('doublon');
    expect(result.claim.amountApproved).toBeUndefined();
  });

  it('refuses an actor who may not decide', () => {
    expectRefused(
      decideClaim(fresh(), id('DOC-4410'), { approved: true }, 'gestionnaire' as InsurerRole),
      /rôle/i,
    );
  });

  it('cannot reach another insurer’s claim', () => {
    expectRefused(decideClaim(fresh(), id('DOC-4412'), { approved: true }, ADMIN), 'Réclamation introuvable.');
  });

  it('refuses to decide a claim twice', () => {
    expectRefused(
      decideClaim(fresh(), id('DOC-4405'), { approved: true }, ADMIN),
      'Cette réclamation a déjà été traitée.',
    );
  });

  it('refuses to validate while a line still awaits accord préalable, but still lets it be rejected', () => {
    const state = fresh();
    const pending: InsurerState = {
      ...state,
      claims: state.claims.map((c) =>
        c.id === 'DOC-4410'
          ? { ...c, dispensedLines: c.dispensedLines.map((l) => ({ ...l, requiresPriorAuthorisation: true })) }
          : c,
      ),
    };
    expectRefused(
      decideClaim(pending, id('DOC-4410'), { approved: true }, ADMIN),
      'Une autorisation préalable est encore en attente sur cette réclamation.',
    );
    const rejected = decideClaim(pending, id('DOC-4410'), { approved: false, rejectionCode: 'doublon' }, ADMIN);
    expect(rejected.ok && rejected.claim.claimStatus).toBe('rejetee');
  });

  it('refuses to validate without proof of delivery', () => {
    const state = fresh();
    const noProof: InsurerState = {
      ...state,
      claims: state.claims.map((c) => (c.id === 'DOC-4410' ? { ...c, proofOfDelivery: undefined } : c)),
    };
    expectRefused(
      decideClaim(noProof, id('DOC-4410'), { approved: true }, ADMIN),
      /preuve de délivrance/i,
    );
  });
});

/* -------------------------------------------------------- bordereau batch */

describe('generateReimbursementBatch', () => {
  it('is reserved to the administrator', () => {
    expectRefused(
      generateReimbursementBatch(fresh(), 'est-pha-kaloum', AGENT),
      'Réservé à l’administrateur assureur.',
    );
  });

  it('totals the pharmacy’s validated claims and marks them paid', () => {
    const state = fresh();
    const validated = listClaims(state, 'validee').filter((c) => c.pharmacy.id === 'est-pha-kaloum');
    const expected = validated.reduce((sum, c) => sum + (c.amountApproved ?? c.amountClaimed), 0);
    expect(validated).toHaveLength(2);

    const result = generateReimbursementBatch(state, 'est-pha-kaloum', ADMIN, { now: NOW, actorName: 'Jean Claude Kolie' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.batch.total).toBe(expected);
    expect(result.batch.total).toBe(81_600);
    expect(result.batch.reference).toMatch(/^BRD-/);

    for (const c of validated) {
      const after = claim(result.state, c.id);
      expect(after.claimStatus).toBe('payee');
      expect(after.reimbursementBatch).toEqual({ reference: result.batch.reference, paidAt: NOW });
    }
    // Other pharmacies' claims and the old state are untouched.
    expect(claim(result.state, 'DOC-4410').claimStatus).toBe('soumise');
    expect(claim(state, 'DOC-4405').claimStatus).toBe('validee');
    expect(result.state.batches).toHaveLength(state.batches.length + 1);
    expect(result.state.batches.at(-1)).toMatchObject({ payeeId: 'est-pha-kaloum', payeeKind: 'pharmacie', total: 81_600, generatedBy: 'Jean Claude Kolie' });

    expectRefused(
      generateReimbursementBatch(result.state, 'est-pha-kaloum', ADMIN),
      'Aucune réclamation validée à régler.',
    );
  });

  it('refuses a pharmacy with nothing validated', () => {
    expectRefused(
      generateReimbursementBatch(fresh(), 'est-pha-matam', ADMIN),
      'Aucune réclamation validée à régler.',
    );
  });
});

/* -------------------------------------------------------- verifyEnrolment */

describe('verifyEnrolment', () => {
  it('takes a pending enrolment to verified', () => {
    const state = fresh();
    const result = verifyEnrolment(state, 'mem-MDC-2026-00533', { approved: true }, AGENT, { now: NOW, actorName: 'Ansoumane Djiguinee' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.member.status).toBe('verifie');
    expect(result.member.enrolment?.decidedBy).toBe('Ansoumane Djiguinee');
    expect(state.members.find((m) => m.id === 'mem-MDC-2026-00533')!.status).toBe('en_attente');
  });

  it('refuses only with a reason', () => {
    expectRefused(
      verifyEnrolment(fresh(), 'mem-MDC-2026-00561', { approved: false, reason: '  ' }, ADMIN),
      'Un motif de refus est obligatoire.',
    );
    const result = verifyEnrolment(fresh(), 'mem-MDC-2026-00561', { approved: false, reason: 'Numéro illisible' }, ADMIN);
    expect(result.ok && result.member.status).toBe('refuse');
    expect(result.ok && result.member.enrolment?.refusalReason).toBe('Numéro illisible');
  });

  it('refuses a member that is not pending, or not ours', () => {
    expectRefused(
      verifyEnrolment(fresh(), 'mem-MDC-2026-00417', { approved: true }, AGENT),
      'Cette adhésion a déjà été traitée.',
    );
    expectRefused(verifyEnrolment(fresh(), 'mem-ADK-2026-00128', { approved: true }, AGENT), 'Assuré introuvable.');
  });
});

/* ---------------------------------------------------- decideAuthorisation */

describe('decideAuthorisation', () => {
  it('lists the line awaiting accord préalable', () => {
    const pending = listPendingAuthorisations(fresh());
    expect(pending.map((c) => c.id)).toEqual(['DOC-4423']);
  });

  it('needs an authorisation number to approve', () => {
    expectRefused(
      decideAuthorisation(fresh(), id('DOC-4423'), 'l2', { approved: true }, AGENT),
      'Un numéro d’accord est obligatoire pour autoriser.',
    );
    const result = decideAuthorisation(fresh(), id('DOC-4423'), 'l2', { approved: true, authorisationNumber: 'ACC-2026-0091' }, AGENT, { now: NOW });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.claim.dispensedLines.find((l) => l.id === 'l2')!.authorisationNumber).toBe('ACC-2026-0091');
    expect(listPendingAuthorisations(result.state)).toEqual([]);
  });

  it('needs a reason to refuse, and then the line is no longer covered', () => {
    expectRefused(
      decideAuthorisation(fresh(), id('DOC-4423'), 'l2', { approved: false }, AGENT),
      'Un motif est obligatoire pour refuser l’accord préalable.',
    );
    const result = decideAuthorisation(fresh(), id('DOC-4423'), 'l2', { approved: false, reason: 'Indication non justifiée' }, AGENT);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.claim.dispensedLines.find((l) => l.id === 'l2')!.coverageRate).toBe(0);
    // Only the paracetamol line is left on the insurer: 80 % of 12 000.
    expect(result.claim.amountClaimed).toBe(9_600);
    expect(listPendingAuthorisations(result.state)).toEqual([]);
  });

  it.each(['validee', 'payee', 'rejetee'] as const)('refuses to decide on a %s claim', (status) => {
    const state = fresh();
    const decided: InsurerState = {
      ...state,
      claims: state.claims.map((c) => (c.id === 'DOC-4423' ? { ...c, claimStatus: status } : c)),
    };
    expectRefused(
      decideAuthorisation(decided, id('DOC-4423'), 'l2', { approved: true, authorisationNumber: 'ACC-1' }, AGENT),
      'Cette réclamation a déjà été traitée.',
    );
  });

  it('still decides on a submitted claim', () => {
    const state = fresh();
    const submitted: InsurerState = {
      ...state,
      claims: state.claims.map((c) => (c.id === 'DOC-4423' ? { ...c, claimStatus: 'soumise' } : c)),
    };
    expect(decideAuthorisation(submitted, id('DOC-4423'), 'l2', { approved: true, authorisationNumber: 'ACC-1' }, AGENT).ok).toBe(true);
  });

  it('refuses a line that needs no accord, or one already decided', () => {
    expectRefused(
      decideAuthorisation(fresh(), id('DOC-4423'), 'l1', { approved: true, authorisationNumber: 'X' }, AGENT),
      'Cette ligne ne demande pas d’accord préalable.',
    );
    const once = decideAuthorisation(fresh(), id('DOC-4423'), 'l2', { approved: true, authorisationNumber: 'ACC-1' }, AGENT);
    if (!once.ok) throw new Error('setup');
    expectRefused(
      decideAuthorisation(once.state, id('DOC-4423'), 'l2', { approved: true, authorisationNumber: 'ACC-2' }, AGENT),
      'Cet accord préalable a déjà été décidé.',
    );
  });
});

/* ---------------------------------------------------------------- privacy */

function forbiddenKeys(value: unknown, path = '$'): string[] {
  if (value === null || typeof value !== 'object' || value instanceof Date) return [];
  const found: string[] = [];
  for (const key of Object.keys(value)) {
    if (key === 'patientPhone' || key === 'deliveryAddress') found.push(`${path}.${key}`);
    found.push(...forbiddenKeys((value as Record<string, unknown>)[key], `${path}.${key}`));
  }
  return found;
}

describe('privacy', () => {
  it('the server records do hold the phone and address (so the test means something)', () => {
    expect(forbiddenKeys(fresh().claims).length).toBeGreaterThan(0);
  });

  it('no returned claim view carries a patientPhone or deliveryAddress key', () => {
    const state = fresh();
    const returned: unknown[] = [
      listClaims(state),
      listPendingAuthorisations(state),
      ...(['a_soumettre', 'soumise', 'validee', 'rejetee', 'payee'] as const).map((s) => listClaims(state, s)),
    ];
    const decided = decideClaim(state, id('DOC-4410'), { approved: true }, ADMIN);
    const rejected = decideClaim(state, id('DOC-4419'), { approved: false, rejectionCode: 'doublon' }, ADMIN);
    const authorised = decideAuthorisation(state, id('DOC-4423'), 'l2', { approved: true, authorisationNumber: 'ACC-9' }, ADMIN);
    for (const r of [decided, rejected, authorised]) {
      expect(r.ok).toBe(true);
      if (r.ok) returned.push(r.claim, listClaims(r.state));
    }
    const batch = generateReimbursementBatch(state, 'est-pha-kaloum', ADMIN);
    if (batch.ok) returned.push(batch.batch, listClaims(batch.state));
    expect(forbiddenKeys(returned)).toEqual([]);
  });
});
