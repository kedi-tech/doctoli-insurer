/**
 * The insurer portal's records and views.
 *
 * Two layers, on purpose. A `ClaimRecord` is what the server holds about a
 * pharmacy invoice, including the patient's phone and delivery address it
 * received from the order. An `InsurerClaim` is what the portal is given: the
 * shared `InsurerClaimView` (which types `patientPhone` and `deliveryAddress`
 * as `never`) plus the fields fraud review and the dashboards need. Only
 * `toClaimView` in ./views turns the one into the other.
 */

import type { CareVoucher } from '@doctoli/domain/care-voucher';
import type { InsuredMember } from '@doctoli/domain/coverage';
import type {
  DeliveryAddress,
  InsurerClaimView,
  PharmacySummary,
  ProofOfDelivery,
  PublicOrderId,
} from '@doctoli/domain/dto';
import type { FraudSignalKind } from '@doctoli/domain/fraud';
import type { Gnf } from '@doctoli/domain/money';
import type { PartnerEstablishment } from '@doctoli/domain/network';
import type { QuoteLine, QuoteLineId } from '@doctoli/domain/quote';

/** An entreprise souscriptrice: data inside the portal, never a login. */
export type Company = {
  id: string;
  insurerId: string;
  name: string;
  sector: string;
};

/**
 * What the card-reading model returned at enrolment, kept so the agent who
 * verifies rights sees how sure the reading was. Mirrors the patient app's
 * `CardReading`.
 */
export type CardReadingSnapshot = {
  lastName: string;
  firstName: string;
  insurerName: string;
  companyName?: string;
  memberNumber: string;
  validUntil?: Date;
  confidence: 'haute' | 'basse';
  lowConfidenceFields?: string[];
};

export type Enrolment = {
  source: 'photo' | 'manual';
  submittedAt: Date;
  reading?: CardReadingSnapshot;
  decidedAt?: Date;
  decidedBy?: string;
  refusalReason?: string;
};

export type MemberRecord = InsuredMember & { enrolment?: Enrolment };

/** The insurer's answer on one line that needed accord préalable. */
export type AuthorisationDecision = {
  approved: boolean;
  authorisationNumber?: string;
  reason?: string;
  decidedAt: Date;
  decidedBy: string;
};

/**
 * How the medicine changed hands. The shared `ProofOfDelivery` does not say,
 * so the portal keeps it beside the proof: a courier's scan at the door, the
 * patient's QR scanned at the counter, or the counter withdrawal code.
 */
export type HandoverKind = 'scan_livraison' | 'qr' | 'code_comptoir';

export const HANDOVER_KIND_LABEL: Record<HandoverKind, string> = {
  scan_livraison: 'Scan livraison',
  qr: 'QR',
  code_comptoir: 'Code comptoir',
};

/** Server-side record of one pharmacy invoice. Never handed to a screen as is. */
export type ClaimRecord = {
  id: PublicOrderId;
  insurerId: string;
  memberId: string;
  beneficiaryId: string;
  companyId?: string;
  claimStatus: InsurerClaimView['claimStatus'];
  pharmacy: PharmacySummary;
  prescriptionImageUris: string[];
  dispensedLines: QuoteLine[];
  amountClaimed: Gnf;
  /** Set when validated; at most `amountClaimed`. */
  amountApproved?: Gnf;
  rejectionCode?: RejectionCode;
  member: InsurerClaimView['member'];
  patientPaymentProof: InsurerClaimView['patientPaymentProof'];
  /** Absent until the medicine has been handed over; nothing is paid without it. */
  proofOfDelivery?: ProofOfDelivery;
  /** Absent on older records: read as a courier scan. */
  handoverKind?: HandoverKind;
  reimbursementBatch?: { reference: string; paidAt: Date };
  prescriptionFingerprint: string;
  /** The bon de prise en charge of the consultation that led to this ordonnance, if any. */
  voucherId?: string;
  submittedAt: Date;
  decidedAt?: Date;
  decidedBy?: string;
  authorisations?: Record<QuoteLineId, AuthorisationDecision>;
  /** Held by the server from the order; the insurer view never carries them. */
  patientPhone: string;
  deliveryAddress?: DeliveryAddress;
};

/**
 * What the portal shows for a claim. `proofOfDelivery` is optional here
 * (required on the shared view) because a claim awaiting accord préalable has
 * not been dispensed yet; `patientPhone?: never` and `deliveryAddress?: never`
 * are kept from `InsurerClaimView`.
 */
export type InsurerClaim = Omit<InsurerClaimView, 'proofOfDelivery'> & {
  proofOfDelivery?: ProofOfDelivery;
  insurerId: string;
  memberId: string;
  beneficiaryId: string;
  companyId?: string;
  amountApproved?: Gnf;
  rejectionCode?: RejectionCode;
  handoverKind?: HandoverKind;
  prescriptionFingerprint: string;
  voucherId?: string;
  submittedAt: Date;
  decidedAt?: Date;
  decidedBy?: string;
  authorisations?: Record<QuoteLineId, AuthorisationDecision>;
};

/**
 * A care voucher as the server holds it: the shared `CareVoucher` plus the
 * insurer's decision and the bordereau that settled it.
 *
 * The bon is issued by the establishment's front desk after an automatic
 * rights check; no insurer agent has looked at it. Once used (`utilise`) it
 * is the establishment's claim, and it is decided exactly like a pharmacy
 * invoice — validated (possibly for less) or rejected with a code — before
 * any bordereau may pay it. `utilise` is its proof that care was given.
 */
export type VoucherRecord = CareVoucher & {
  /** Set when validated; at most `insurerShare`. */
  amountApproved?: Gnf;
  rejectionCode?: RejectionCode;
  decidedAt?: Date;
  decidedBy?: string;
  reimbursementBatch?: { reference: string; paidAt: Date };
};

/** Who a bordereau pays: a pharmacy (its invoices) or an establishment (its vouchers). */
export type PayeeKind = 'pharmacie' | 'etablissement';

/** A bordereau: one settlement to one payee, covering its validated claims or used vouchers. */
export type ReimbursementBatch = {
  reference: string;
  insurerId: string;
  payeeId: string;
  payeeKind: PayeeKind;
  payeeName: string;
  /** Pharmacy invoice ids (DOC-…) or voucher ids (bon-…). */
  claimIds: string[];
  total: Gnf;
  paidAt: Date;
  generatedBy: string;
};

/**
 * "Marquer comme examinée" on one fraud signal. Keyed by `signalId` (kind +
 * sorted claim ids, see ./alerts), so a signal that grows a new claim is a new
 * signal and comes back as open. Reviewing decides nothing about the claims.
 */
export type AlertReview = {
  signalId: string;
  kind: FraudSignalKind;
  claimIds: string[];
  reviewedBy: string;
  reviewedAt: Date;
};

export const REJECTION_CODES = {
  hors_garantie: 'Médicament hors garantie',
  doublon: 'Ordonnance déjà remboursée',
  plafond_atteint: 'Plafond annuel atteint',
  preuve_insuffisante: 'Preuve de délivrance insuffisante',
  ordonnance_invalide: 'Ordonnance invalide ou expirée',
} as const;

export type RejectionCode = keyof typeof REJECTION_CODES;

/**
 * Everything the mock server holds. `seedWorld` builds it for every insurer;
 * `scopeState` cuts it down to one before the portal ever sees it.
 */
export type InsurerState = {
  members: MemberRecord[];
  companies: Company[];
  claims: ClaimRecord[];
  vouchers: VoucherRecord[];
  network: PartnerEstablishment[];
  batches: ReimbursementBatch[];
  alertReviews: AlertReview[];
};

/** A business refusal: returned, never thrown, and worded for the screen. */
export type Refusal = { ok: false; reason: string };
