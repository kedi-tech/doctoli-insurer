/**
 * What the portal reads: claim views (never records) and fraud signals.
 *
 * `toClaimView` copies the allowed fields one by one rather than spreading the
 * record and deleting what is forbidden. A spread is how a field added to the
 * record next year leaks into the insurer's screen; a list of what may cross
 * is the only version of this that stays safe by default. The patient's phone
 * and delivery address are therefore not hidden, they are never copied — no
 * returned object has those keys at all.
 */

import { detectFraud, type FraudSignal } from '@doctoli/domain/fraud';
import type { ClaimStatus } from '@doctoli/domain/dto';
import { gnf } from '@doctoli/domain/money';

import type { ClaimRecord, InsurerClaim, InsurerState } from '@/lib/domain/types';

export function toClaimView(r: ClaimRecord): InsurerClaim {
  const view: InsurerClaim = {
    role: 'insurer',
    id: r.id,
    claimStatus: r.claimStatus,
    pharmacy: { ...r.pharmacy, location: { ...r.pharmacy.location } },
    prescriptionImageUris: [...r.prescriptionImageUris],
    dispensedLines: r.dispensedLines.map((l) => ({ ...l })),
    amountClaimed: r.amountClaimed,
    member: { ...r.member },
    patientPaymentProof: { ...r.patientPaymentProof },
    insurerId: r.insurerId,
    memberId: r.memberId,
    beneficiaryId: r.beneficiaryId,
    prescriptionFingerprint: r.prescriptionFingerprint,
    submittedAt: r.submittedAt,
  };
  if (r.proofOfDelivery) {
    view.proofOfDelivery = {
      ...r.proofOfDelivery,
      location: { ...r.proofOfDelivery.location },
    };
  }
  if (r.companyId !== undefined) view.companyId = r.companyId;
  if (r.amountApproved !== undefined) view.amountApproved = r.amountApproved;
  if (r.rejectionCode !== undefined) view.rejectionCode = r.rejectionCode;
  if (r.reimbursementBatch) view.reimbursementBatch = { ...r.reimbursementBatch };
  if (r.handoverKind) view.handoverKind = r.handoverKind;
  if (r.voucherId) view.voucherId = r.voucherId;
  if (r.decidedAt) view.decidedAt = r.decidedAt;
  if (r.decidedBy) view.decidedBy = r.decidedBy;
  if (r.authorisations) view.authorisations = { ...r.authorisations };
  return view;
}

export function listClaims(state: InsurerState, status?: ClaimStatus): InsurerClaim[] {
  return state.claims.filter((c) => status === undefined || c.claimStatus === status).map(toClaimView);
}

/** A usable proof of delivery: a real scan time and a named courier or counter agent. */
export function hasProofOfDelivery(c: { proofOfDelivery?: ClaimRecord['proofOfDelivery'] }): boolean {
  const p = c.proofOfDelivery;
  return !!p && p.scannedAt instanceof Date && !Number.isNaN(p.scannedAt.getTime()) && p.courierId.trim() !== '';
}

/** A line needing accord préalable that the insurer has not answered yet. */
export function hasPendingAuthorisation(r: ClaimRecord): boolean {
  return r.dispensedLines.some(
    (l) => l.requiresPriorAuthorisation && !l.authorisationNumber && !r.authorisations?.[l.id],
  );
}

export function listPendingAuthorisations(state: InsurerState): InsurerClaim[] {
  return state.claims.filter(hasPendingAuthorisation).map(toClaimView);
}

/**
 * Fraud signals over the claims the pharmacies have submitted (an
 * 'a_soumettre' invoice has not reached the insurer yet). These are flags for
 * a human to review; nothing here changes a claim's status.
 */
export function fraudSignals(state: InsurerState): FraudSignal[] {
  const members = new Map(state.members.map((m) => [m.id, m]));
  const submitted = state.claims.filter((c) => c.claimStatus !== 'a_soumettre');
  return detectFraud(
    submitted.map((c) => ({
      id: c.id,
      memberId: c.memberId,
      pharmacyId: c.pharmacy.id,
      prescriptionFingerprint: c.prescriptionFingerprint,
      amount: c.amountClaimed,
      submittedAt: c.submittedAt,
      locationVarianceMetres: c.proofOfDelivery?.locationVariance?.metres,
    })),
    {
      ceilingFor: (id) => members.get(id)?.annualCeiling ?? gnf(0),
      // `consumed` is what was booked before these claims (see the seed), which
      // is what detectFraud expects: consumption EXCLUDING the claims it is given.
      consumedFor: (id) => members.get(id)?.consumed ?? gnf(0),
    },
  );
}
