/**
 * Pure reads behind the Réclamations and Autorisations screens.
 *
 * Two sources of claims reach the insurer: a pharmacy's invoice (a
 * `ClaimRecord`) and an establishment's used care voucher (issued by the
 * establishment's front desk, never seen by an agent before). Both are decided
 * the same way — validated, possibly for less, or rejected with a code —
 * before a bordereau pays them. Both are listed as rows; everything returned is built from `toClaimView` or from
 * fields picked one by one, so no output carries the patient's phone or
 * address.
 *
 * Fraud signals are only shown: `allowedClaimActions` takes no signal at all,
 * so a flag cannot block or reject anything (CDC-7 EF-5.3).
 */

import { DELIVERY_VARIANCE_FLAG_METRES } from '@doctoli/domain/checkpoint';
import type { ClaimStatus } from '@doctoli/domain/dto';
import { fraudLabel, type FraudSignal, type FraudSignalKind } from '@doctoli/domain/fraud';
import { addGnf, gnf, type Gnf } from '@doctoli/domain/money';

import { signalId } from '@/lib/domain/alerts';
import { PENDING_AUTHORISATION_REFUSAL, VOUCHER_NOT_USED } from '@/lib/domain/mock-api';
import {
  HANDOVER_KIND_LABEL,
  REJECTION_CODES,
  type ClaimRecord,
  type InsurerClaim,
  type InsurerState,
  type VoucherRecord,
} from '@/lib/domain/types';
import { fraudSignals, hasPendingAuthorisation, hasProofOfDelivery, toClaimView } from '@/lib/domain/views';

export type ClaimSource = 'pharmacie' | 'etablissement';

export const SOURCE_LABEL: Record<ClaimSource, string> = { pharmacie: 'Pharmacie', etablissement: 'Établissement' };

/**
 * An issued voucher has not been used yet (`a_soumettre`); a used one waits
 * for the insurer (`soumise`) until validated or rejected, and is `payee` once
 * a bordereau settles it. A cancelled voucher is not a claim.
 */
export function voucherClaimStatus(v: VoucherRecord): ClaimStatus | null {
  if (v.status === 'annule') return null;
  if (v.status === 'emis') return 'a_soumettre';
  if (v.reimbursementBatch) return 'payee';
  if (v.rejectionCode) return 'rejetee';
  if (v.amountApproved !== undefined) return 'validee';
  return 'soumise';
}

function names(state: InsurerState, memberId: string, beneficiaryId: string, fallback?: string) {
  const member = state.members.find((m) => m.id === memberId);
  return {
    memberName: member?.beneficiaries[0]?.fullName ?? fallback ?? memberId,
    beneficiaryName: member?.beneficiaries.find((b) => b.id === beneficiaryId)?.fullName ?? fallback ?? beneficiaryId,
  };
}

function establishmentName(state: InsurerState, id: string): string {
  return state.network.find((e) => e.id === id)?.name ?? id;
}

/* ---------------------------------------------------------------- rows */

export type ClaimRow = {
  id: string;
  source: ClaimSource;
  memberId: string;
  memberName: string;
  beneficiaryName: string;
  payeeId: string;
  payeeName: string;
  amountClaimed: Gnf;
  date: Date;
  status: ClaimStatus;
  /** Part of at least one fraud signal. Shown, never acted on. */
  flagged: boolean;
};

export function claimRows(state: InsurerState, signals: readonly FraudSignal[] = fraudSignals(state)): ClaimRow[] {
  const flagged = new Set(signals.flatMap((s) => s.claimIds));
  const pharmacy: ClaimRow[] = state.claims.map((c) => ({
    id: c.id,
    source: 'pharmacie',
    memberId: c.memberId,
    ...names(state, c.memberId, c.beneficiaryId, c.member.fullName),
    payeeId: c.pharmacy.id,
    payeeName: c.pharmacy.name,
    amountClaimed: c.amountClaimed,
    date: c.submittedAt,
    status: c.claimStatus,
    flagged: flagged.has(c.id),
  }));
  const establishment: ClaimRow[] = [];
  for (const v of state.vouchers) {
    const status = voucherClaimStatus(v);
    if (!status) continue;
    establishment.push({
      id: v.id,
      source: 'etablissement',
      memberId: v.memberId,
      ...names(state, v.memberId, v.beneficiaryId),
      payeeId: v.establishmentId,
      payeeName: establishmentName(state, v.establishmentId),
      amountClaimed: v.insurerShare,
      date: v.issuedAt,
      status,
      flagged: flagged.has(v.id),
    });
  }
  return [...pharmacy, ...establishment].sort((a, b) => b.date.getTime() - a.date.getTime() || a.id.localeCompare(b.id));
}

export type ClaimFilter = { status?: ClaimStatus | 'toutes'; source?: ClaimSource | 'toutes' };

export function filterClaimRows(rows: readonly ClaimRow[], filter: ClaimFilter): ClaimRow[] {
  return rows.filter(
    (r) =>
      (!filter.status || filter.status === 'toutes' || r.status === filter.status) &&
      (!filter.source || filter.source === 'toutes' || r.source === filter.source),
  );
}

/* ------------------------------------------------------------- actions */

export type ActionGate = { allowed: true } | { allowed: false; reason: string };

export const MISSING_PROOF = 'Preuve de délivrance manquante : validation impossible.';
const NOT_SUBMITTED = 'Cette réclamation n’a pas encore été soumise par la pharmacie.';
const ALREADY_DECIDED = 'Cette réclamation a déjà été traitée.';

const OK: ActionGate = { allowed: true };
const no = (reason: string): ActionGate => ({ allowed: false, reason });

/**
 * What the claim screen offers, per status. Mirrors the mock API's refusals
 * so a button is not shown only to be refused; the API still checks.
 */
export function allowedClaimActions(input: {
  source: ClaimSource;
  status: ClaimStatus;
  hasProof: boolean;
  pendingAuthorisation: boolean;
}): { validate: ActionGate; reject: ActionGate } {
  if (input.status === 'a_soumettre') {
    const reason = input.source === 'etablissement' ? VOUCHER_NOT_USED : NOT_SUBMITTED;
    return { validate: no(reason), reject: no(reason) };
  }
  if (input.status !== 'soumise') return { validate: no(ALREADY_DECIDED), reject: no(ALREADY_DECIDED) };
  if (input.pendingAuthorisation) return { validate: no(PENDING_AUTHORISATION_REFUSAL), reject: OK };
  if (!input.hasProof) return { validate: no(MISSING_PROOF), reject: OK };
  return { validate: OK, reject: OK };
}

/* -------------------------------------------------------------- detail */

/** "Livraison à 820 m de l'adresse enregistrée", above the shared 500 m flag only. */
export function varianceWarning(metres: number | undefined): string | null {
  if (metres === undefined || metres <= DELIVERY_VARIANCE_FLAG_METRES) return null;
  return `Livraison à ${Math.round(metres)} m de l'adresse enregistrée`;
}

export type ProofView = {
  kindLabel: string;
  at: Date;
  latitude: number;
  longitude: number;
  courierId: string;
  capturedOffline: boolean;
  varianceWarning: string | null;
};

export type VoucherView = {
  id: string;
  act: string;
  memberId: string;
  memberName: string;
  beneficiaryName: string;
  establishmentId: string;
  establishmentName: string;
  tariff: Gnf;
  /** What the establishment claims from the insurer. */
  insurerShare: Gnf;
  patientShare: Gnf;
  issuedAt: Date;
  status: ClaimStatus;
  amountApproved?: Gnf;
  decidedAt?: Date;
  decidedBy?: string;
  rejectionLabel?: string;
  reimbursementBatch?: { reference: string; paidAt: Date };
};

export type SignalView = { id: string; kind: FraudSignalKind; label: string; claimIds: string[] };

export type PharmacyClaimDetail = {
  source: 'pharmacie';
  claim: InsurerClaim;
  memberName: string;
  beneficiaryName: string;
  /** Every active line at full price. */
  totalAmount: Gnf;
  /** The approved amount once validated, else the amount claimed. */
  insurerShare: Gnf;
  patientShare: Gnf;
  proof: ProofView | null;
  voucher: VoucherView | null;
  signals: SignalView[];
  pendingAuthorisation: boolean;
  rejectionLabel?: string;
  actions: { validate: ActionGate; reject: ActionGate };
};

export type EstablishmentClaimDetail = {
  source: 'etablissement';
  voucher: VoucherView;
  /** Pharmacy claims for ordonnances written during this consultation. */
  linkedClaimIds: string[];
  signals: SignalView[];
  actions: { validate: ActionGate; reject: ActionGate };
};

export type ClaimDetail = PharmacyClaimDetail | EstablishmentClaimDetail;

function voucherView(state: InsurerState, v: VoucherRecord): VoucherView | null {
  const status = voucherClaimStatus(v);
  if (!status) return null;
  return {
    id: v.id,
    act: v.act,
    memberId: v.memberId,
    ...names(state, v.memberId, v.beneficiaryId),
    establishmentId: v.establishmentId,
    establishmentName: establishmentName(state, v.establishmentId),
    tariff: v.tariff,
    insurerShare: v.insurerShare,
    patientShare: v.patientShare,
    issuedAt: v.issuedAt,
    status,
    ...(v.amountApproved !== undefined ? { amountApproved: v.amountApproved } : {}),
    ...(v.decidedAt ? { decidedAt: v.decidedAt } : {}),
    ...(v.decidedBy ? { decidedBy: v.decidedBy } : {}),
    ...(v.rejectionCode ? { rejectionLabel: REJECTION_CODES[v.rejectionCode] ?? v.rejectionCode } : {}),
    ...(v.reimbursementBatch ? { reimbursementBatch: { ...v.reimbursementBatch } } : {}),
  };
}

function proofView(c: ClaimRecord): ProofView | null {
  const p = c.proofOfDelivery;
  if (!p || !hasProofOfDelivery(c)) return null;
  return {
    kindLabel: HANDOVER_KIND_LABEL[c.handoverKind ?? 'scan_livraison'],
    at: p.scannedAt,
    latitude: p.location.latitude,
    longitude: p.location.longitude,
    courierId: p.courierId,
    capturedOffline: p.capturedOffline,
    varianceWarning: varianceWarning(p.locationVariance?.metres),
  };
}

function signalsOf(id: string, signals: readonly FraudSignal[]): SignalView[] {
  return signals
    .filter((s) => s.claimIds.includes(id))
    .map((s) => ({ id: signalId(s), kind: s.kind, label: fraudLabel(s.kind), claimIds: [...s.claimIds].sort() }));
}

/** Everything the claim screen shows, or null when the id is unknown or not ours. */
export function claimDetail(
  state: InsurerState,
  id: string,
  signals: readonly FraudSignal[] = fraudSignals(state),
): ClaimDetail | null {
  const record = state.claims.find((c) => c.id === id);
  if (record) {
    const claim = toClaimView(record);
    const totalAmount = addGnf(
      ...record.dispensedLines.filter((l) => !l.refusedByPatient).map((l) => gnf(l.unitPrice * l.quantity)),
    );
    const pendingAuthorisation = hasPendingAuthorisation(record);
    const voucher = record.voucherId ? state.vouchers.find((v) => v.id === record.voucherId) : undefined;
    return {
      source: 'pharmacie',
      claim,
      ...names(state, record.memberId, record.beneficiaryId, record.member.fullName),
      totalAmount,
      insurerShare: record.amountApproved ?? record.amountClaimed,
      patientShare: gnf(Math.max(0, totalAmount - record.amountClaimed)),
      proof: proofView(record),
      voucher: voucher ? voucherView(state, voucher) : null,
      signals: signalsOf(record.id, signals),
      pendingAuthorisation,
      ...(record.rejectionCode ? { rejectionLabel: REJECTION_CODES[record.rejectionCode] ?? record.rejectionCode } : {}),
      actions: allowedClaimActions({
        source: 'pharmacie',
        status: record.claimStatus,
        hasProof: hasProofOfDelivery(record),
        pendingAuthorisation,
      }),
    };
  }
  const v = state.vouchers.find((x) => x.id === id);
  const view = v ? voucherView(state, v) : null;
  if (!view) return null;
  return {
    source: 'etablissement',
    voucher: view,
    linkedClaimIds: state.claims.filter((c) => c.voucherId === view.id).map((c) => c.id),
    signals: signalsOf(view.id, signals),
    // A used voucher is its own proof that care was given.
    actions: allowedClaimActions({
      source: 'etablissement',
      status: view.status,
      hasProof: v!.status === 'utilise',
      pendingAuthorisation: false,
    }),
  };
}

/* ------------------------------------------------------ authorisations */

export type AuthorisationRow = {
  claimId: string;
  lineId: string;
  label: string;
  quantity: number;
  unitPrice: Gnf;
  lineTotal: Gnf;
  memberId: string;
  memberName: string;
  beneficiaryName: string;
  pharmacyName: string;
  submittedAt: Date;
};

/** One row per quote line still awaiting the insurer's accord préalable, oldest first. */
export function authorisationRows(state: InsurerState): AuthorisationRow[] {
  const rows: AuthorisationRow[] = [];
  for (const c of state.claims) {
    for (const l of c.dispensedLines) {
      if (!l.requiresPriorAuthorisation || l.authorisationNumber || c.authorisations?.[l.id]) continue;
      rows.push({
        claimId: c.id,
        lineId: l.id,
        label: l.label,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        lineTotal: gnf(l.unitPrice * l.quantity),
        memberId: c.memberId,
        ...names(state, c.memberId, c.beneficiaryId, c.member.fullName),
        pharmacyName: c.pharmacy.name,
        submittedAt: c.submittedAt,
      });
    }
  }
  return rows.sort(
    (a, b) => a.submittedAt.getTime() - b.submittedAt.getTime() || a.claimId.localeCompare(b.claimId) || a.lineId.localeCompare(b.lineId),
  );
}
