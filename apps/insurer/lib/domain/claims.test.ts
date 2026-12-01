import { describe, expect, it } from 'vitest';

import { publicOrderId } from '@doctoli/domain/dto';
import { fraudLabel } from '@doctoli/domain/fraud';

import {
  allowedClaimActions,
  authorisationRows,
  claimDetail,
  claimRows,
  filterClaimRows,
  varianceWarning,
  voucherClaimStatus,
} from '@/lib/domain/claims';
import { decideAuthorisation } from '@/lib/domain/mock-api';
import { InsurerRole } from '@/lib/domain/permissions';
import { scopeState } from '@/lib/domain/scope';
import { seedWorld } from '@/lib/domain/seed';
import type { InsurerState } from '@/lib/domain/types';

const NOW = new Date('2026-11-25T10:00:00Z');
const fresh = (): InsurerState => scopeState(seedWorld(NOW), 'ins-mdc');

/* --------------------------------------------------------------- rows */

describe('claimRows', () => {
  const rows = claimRows(fresh());
  const row = (id: string) => rows.find((r) => r.id === id)!;

  it('lists every pharmacy claim and every issued or used care voucher', () => {
    expect(rows.filter((r) => r.source === 'pharmacie')).toHaveLength(12);
    expect(rows.filter((r) => r.source === 'etablissement').map((r) => r.id).sort()).toEqual([
      'bon-MDC-2026-00417-1',
      'bon-MDC-2026-00417-2',
      'bon-MDC-2026-00417-3',
    ]);
  });

  it('builds a pharmacy row: member, beneficiary, payee, amount, status, fraud flag', () => {
    expect(row('DOC-4410')).toMatchObject({
      source: 'pharmacie',
      memberId: 'mem-MDC-2026-00417',
      memberName: 'Diaby Ibrahim',
      beneficiaryName: 'Mamadou Saliou Diallo',
      payeeId: 'est-pha-kaloum',
      payeeName: 'Pharmacie Démo du Port',
      amountClaimed: 41_600,
      status: 'soumise',
      flagged: true,
    });
    expect(row('DOC-4403').flagged).toBe(false);
    expect(row('DOC-4423').flagged).toBe(false);
  });

  it('builds an establishment row from the voucher: insurer share, establishment, derived status', () => {
    expect(row('bon-MDC-2026-00417-3')).toMatchObject({
      source: 'etablissement',
      memberName: 'Diaby Ibrahim',
      beneficiaryName: 'Mamadou Saliou Diallo',
      payeeId: 'est-hop-kaloum',
      payeeName: 'Hôpital Démo de Kaloum',
      amountClaimed: 48_000,
      status: 'validee',
      flagged: false,
    });
    expect(row('bon-MDC-2026-00417-1').status).toBe('a_soumettre');
    // Used, but no agent has decided on it yet.
    expect(row('bon-MDC-2026-00417-2').status).toBe('soumise');
  });

  it('is sorted newest first', () => {
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i - 1]!.date.getTime()).toBeGreaterThanOrEqual(rows[i]!.date.getTime());
    }
  });

  it('leaves a cancelled voucher out', () => {
    const state = fresh();
    const cancelled: InsurerState = {
      ...state,
      vouchers: state.vouchers.map((v) => (v.id === 'bon-MDC-2026-00417-1' ? { ...v, status: 'annule' } : v)),
    };
    expect(claimRows(cancelled).map((r) => r.id)).not.toContain('bon-MDC-2026-00417-1');
  });
});

describe('voucherClaimStatus', () => {
  const v = fresh().vouchers.find((x) => x.id === 'bon-MDC-2026-00417-2')!;
  it('maps emis, utilise (undecided, validated, rejected), settled and annule', () => {
    expect(voucherClaimStatus({ ...v, status: 'emis' })).toBe('a_soumettre');
    expect(voucherClaimStatus(v)).toBe('soumise');
    expect(voucherClaimStatus({ ...v, amountApproved: v.insurerShare })).toBe('validee');
    expect(voucherClaimStatus({ ...v, rejectionCode: 'hors_garantie' })).toBe('rejetee');
    expect(voucherClaimStatus({ ...v, reimbursementBatch: { reference: 'BRD-1', paidAt: NOW } })).toBe('payee');
    expect(voucherClaimStatus({ ...v, status: 'annule' })).toBeNull();
  });
});

describe('filterClaimRows', () => {
  const rows = claimRows(fresh());
  it('filters by status', () => {
    expect(filterClaimRows(rows, { status: 'validee' }).map((r) => r.id).sort()).toEqual([
      'DOC-4403',
      'DOC-4405',
      'bon-MDC-2026-00417-3',
    ]);
  });
  it('filters by source', () => {
    expect(filterClaimRows(rows, { source: 'etablissement' })).toHaveLength(3);
    expect(filterClaimRows(rows, { source: 'pharmacie' })).toHaveLength(12);
  });
  it('combines both, and "toutes" means no filter', () => {
    expect(filterClaimRows(rows, { status: 'validee', source: 'pharmacie' }).map((r) => r.id).sort()).toEqual([
      'DOC-4403',
      'DOC-4405',
    ]);
    expect(filterClaimRows(rows, { status: 'toutes', source: 'toutes' })).toHaveLength(rows.length);
  });
});

/* ------------------------------------------------------------ actions */

describe('allowedClaimActions', () => {
  const base = { source: 'pharmacie' as const, status: 'soumise' as const, hasProof: true, pendingAuthorisation: false };

  it('allows both on a submitted claim with proof', () => {
    expect(allowedClaimActions(base)).toEqual({ validate: { allowed: true }, reject: { allowed: true } });
  });

  it('blocks validation, not rejection, without proof', () => {
    expect(allowedClaimActions({ ...base, hasProof: false })).toEqual({
      validate: { allowed: false, reason: 'Preuve de délivrance manquante : validation impossible.' },
      reject: { allowed: true },
    });
  });

  it('blocks validation, not rejection, while an accord préalable is pending', () => {
    expect(allowedClaimActions({ ...base, pendingAuthorisation: true })).toEqual({
      validate: { allowed: false, reason: 'Une autorisation préalable est encore en attente sur cette réclamation.' },
      reject: { allowed: true },
    });
  });

  it('blocks both on a claim not yet submitted', () => {
    const reason = 'Cette réclamation n’a pas encore été soumise par la pharmacie.';
    expect(allowedClaimActions({ ...base, status: 'a_soumettre' })).toEqual({
      validate: { allowed: false, reason },
      reject: { allowed: false, reason },
    });
  });

  it.each(['validee', 'rejetee', 'payee'] as const)('blocks both on a %s claim', (status) => {
    const reason = 'Cette réclamation a déjà été traitée.';
    expect(allowedClaimActions({ ...base, status })).toEqual({
      validate: { allowed: false, reason },
      reject: { allowed: false, reason },
    });
  });

  it('offers both decisions on a used, undecided care voucher', () => {
    expect(allowedClaimActions({ ...base, source: 'etablissement' })).toEqual({
      validate: { allowed: true },
      reject: { allowed: true },
    });
  });

  it('blocks both on a voucher not yet used: no proof of care', () => {
    const reason = 'Ce bon n’a pas encore été utilisé : aucune preuve de soins, décision impossible.';
    expect(allowedClaimActions({ ...base, source: 'etablissement', status: 'a_soumettre', hasProof: false })).toEqual({
      validate: { allowed: false, reason },
      reject: { allowed: false, reason },
    });
  });

  it('never reads a fraud signal: the inputs have no such field', () => {
    expect(Object.keys(base).sort()).toEqual(['hasProof', 'pendingAuthorisation', 'source', 'status']);
  });
});

/* ------------------------------------------------------------- detail */

describe('claimDetail', () => {
  const state = fresh();

  it('returns null for an unknown or out-of-scope id', () => {
    expect(claimDetail(state, 'DOC-0000')).toBeNull();
    expect(claimDetail(state, 'DOC-4412')).toBeNull();
    expect(claimDetail(state, 'bon-ADK-2026-00128-1')).toBeNull();
  });

  it('shows DOC-4416: amounts, people, proof, variance warning, voucher and signals', () => {
    const d = claimDetail(state, 'DOC-4416');
    if (!d || d.source !== 'pharmacie') throw new Error('expected a pharmacy detail');
    expect(d.memberName).toBe('Diaby Ibrahim');
    expect(d.beneficiaryName).toBe('Aliou Diallo');
    // Artéméther 38 000 at 50 %: 19 000 each side.
    expect(d.claim.amountClaimed).toBe(19_000);
    expect(d.insurerShare).toBe(19_000);
    expect(d.patientShare).toBe(19_000);
    expect(d.proof).toMatchObject({
      kindLabel: 'Scan livraison',
      courierId: 'crs-diallo',
      capturedOffline: false,
      varianceWarning: "Livraison à 820 m de l'adresse enregistrée",
    });
    expect(d.voucher).toMatchObject({ id: 'bon-MDC-2026-00417-2', establishmentName: 'Centre Hospitalier Démo de Dixinn' });
    expect(d.signals.map((s) => s.label)).toEqual([fraudLabel('ecart_position')]);
    expect(d.actions.validate.allowed).toBe(true);
  });

  it('shows the counter and QR handovers, and the offline badge', () => {
    const counter = claimDetail(state, 'DOC-4418');
    const qr = claimDetail(state, 'DOC-4421');
    const offline = claimDetail(state, 'DOC-4415');
    expect(counter?.source === 'pharmacie' && counter.proof?.kindLabel).toBe('Code comptoir');
    expect(qr?.source === 'pharmacie' && qr.proof?.kindLabel).toBe('QR');
    expect(offline?.source === 'pharmacie' && offline.proof?.capturedOffline).toBe(true);
    expect(offline?.source === 'pharmacie' && offline.proof?.varianceWarning).toBeNull();
  });

  it('lists every signal a claim is part of, with its French label', () => {
    const d = claimDetail(state, 'DOC-4410');
    expect(d?.signals.map((s) => s.kind).sort()).toEqual(['frequence_anormale', 'multi_pharmacies']);
  });

  it('a claim awaiting accord préalable has no proof and no allowed action', () => {
    const d = claimDetail(state, 'DOC-4423');
    if (!d || d.source !== 'pharmacie') throw new Error('expected a pharmacy detail');
    expect(d.proof).toBeNull();
    expect(d.pendingAuthorisation).toBe(true);
    expect(d.actions.validate.allowed).toBe(false);
  });

  it('a rejected claim carries its French reason', () => {
    const d = claimDetail(state, 'DOC-4398');
    expect(d?.source === 'pharmacie' && d.rejectionLabel).toBe('Médicament hors garantie');
  });

  it('shows a care voucher as an establishment claim', () => {
    const d = claimDetail(state, 'bon-MDC-2026-00417-3');
    if (!d || d.source !== 'etablissement') throw new Error('expected an establishment detail');
    expect(d.voucher).toMatchObject({
      establishmentName: 'Hôpital Démo de Kaloum',
      beneficiaryName: 'Mamadou Saliou Diallo',
      insurerShare: 48_000,
      patientShare: 12_000,
      status: 'validee',
      amountApproved: 48_000,
      decidedBy: 'Jean Claude Kolie',
    });
    expect(d.actions.validate).toEqual({ allowed: false, reason: 'Cette réclamation a déjà été traitée.' });
  });

  it('offers a decision on a used voucher nobody has decided yet', () => {
    const d = claimDetail(state, 'bon-MDC-2026-00417-2');
    if (!d || d.source !== 'etablissement') throw new Error('expected an establishment detail');
    expect(d.voucher.status).toBe('soumise');
    expect(d.actions).toEqual({ validate: { allowed: true }, reject: { allowed: true } });
  });
});

/* ------------------------------------------------------ authorisations */

describe('authorisationRows', () => {
  it('gives one row per line awaiting accord préalable', () => {
    expect(authorisationRows(fresh())).toEqual([
      {
        claimId: 'DOC-4423',
        lineId: 'l2',
        label: 'Énoxaparine 4000 UI — 10 seringues',
        quantity: 1,
        unitPrice: 85_000,
        lineTotal: 85_000,
        memberId: 'mem-MDC-2026-00417',
        memberName: 'Diaby Ibrahim',
        beneficiaryName: 'Diaby Ibrahim',
        pharmacyName: 'Pharmacie Démo du Port',
        submittedAt: new Date(NOW.getTime() - 0.1 * 86_400_000),
      },
    ]);
  });

  it('gives two rows when one claim has two pending lines', () => {
    const state = fresh();
    const twoLines: InsurerState = {
      ...state,
      claims: state.claims.map((c) =>
        c.id === 'DOC-4423'
          ? { ...c, dispensedLines: c.dispensedLines.map((l) => ({ ...l, requiresPriorAuthorisation: true })) }
          : c,
      ),
    };
    expect(authorisationRows(twoLines).map((r) => r.lineId)).toEqual(['l1', 'l2']);
  });

  it('drops the row once decided', () => {
    const r = decideAuthorisation(fresh(), publicOrderId('DOC-4423'), 'l2', { approved: true, authorisationNumber: 'ACC-1' }, InsurerRole.AGENT);
    if (!r.ok) throw new Error(r.reason);
    expect(authorisationRows(r.state)).toEqual([]);
  });
});

describe('varianceWarning', () => {
  it('speaks only above 500 m', () => {
    expect(varianceWarning(820)).toBe("Livraison à 820 m de l'adresse enregistrée");
    expect(varianceWarning(500)).toBeNull();
    expect(varianceWarning(undefined)).toBeNull();
  });
});
