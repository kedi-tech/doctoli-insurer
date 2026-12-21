/**
 * The insurer's state, read from the backend (FRONTEND-API §4.6).
 *
 * The portal's screens are built on `InsurerState` and the pure views over it
 * (dashboard, claim rows, fraud signals, settlement). Rather than rewrite each
 * screen, the server's lists are mapped into that state and the same views run
 * on it. The server already scopes every list to the signed-in insurer.
 *
 * The insurer endpoints were not observable when this was written (no insurer
 * login), so every row is read defensively from the field names in
 * FRONTEND-API §4.6/§5.7 and `dto.ts`.
 */

import { getAllPages } from '@doctoli/api-client';
import type { FraudSignalKind } from '@doctoli/domain/fraud';
import { bps, gnf } from '@doctoli/domain/money';
import type { PartnerEstablishment, WeeklyHours } from '@doctoli/domain/network';
import { publicOrderId } from '@doctoli/domain/dto';
import type { QuoteLine } from '@doctoli/domain/quote';

import { signalId } from '@/lib/domain/alerts';
import type {
  AlertReview,
  ClaimRecord,
  Company,
  HandoverKind,
  InsurerState,
  MemberRecord,
  ReimbursementBatch,
  RejectionCode,
  VoucherRecord,
} from '@/lib/domain/types';

import { backend } from './client';

type Loose = Record<string, unknown>;

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const obj = (v: unknown): Loose | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Loose) : undefined);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : (obj(v)?.items as unknown[] | undefined) ?? []);
const int = (v: unknown) => Math.max(0, Math.round(num(v) ?? 0));
const money = (v: unknown) => gnf(int(v));

function date(v: unknown): Date | undefined {
  if (typeof v !== 'string' || !v) return undefined;
  const d = new Date(v.length === 10 ? `${v}T00:00:00Z` : v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/* ---------------------------------------------------------------- members */

const RIGHTS = new Set(['en_attente', 'verifie', 'refuse', 'expire']);
const RELATIONS = new Set(['titulaire', 'conjoint', 'enfant']);

export function toMemberRecord(raw: unknown, enrolment?: Loose): MemberRecord | null {
  const m = obj(raw);
  const id = m && (str(m.id) ?? str(m.memberId));
  if (!m || !id) return null;
  const insurer = obj(m.insurer);
  const company = obj(m.company);
  const annualCeiling = int(m.annualCeiling ?? m.ceiling);
  const remaining = num(m.remainingCeiling);
  const status = str(m.status) ?? str(m.rights) ?? 'en_attente';
  const defaultRate = int(m.coverageRateBps);
  const e = enrolment ?? obj(m.enrolment);
  return {
    id,
    insurerId: str(m.insurerId) ?? str(insurer?.id) ?? '',
    insurerName: str(m.insurerName) ?? str(insurer?.name) ?? '',
    companyId: str(m.companyId) ?? str(company?.id),
    companyName: str(m.companyName) ?? str(company?.name),
    policyNumber: str(m.policyNumber) ?? '',
    memberNumber: str(m.memberNumber) ?? '',
    validUntil: date(m.validUntil) ?? new Date(Date.now() + 365 * 86_400_000),
    status: (RIGHTS.has(status) ? status : 'en_attente') as MemberRecord['status'],
    annualCeiling: gnf(annualCeiling),
    consumed: gnf(int(m.consumed ?? (remaining !== undefined ? annualCeiling - remaining : 0))),
    beneficiaries: arr(m.beneficiaries).flatMap((b, i) => {
      const o = obj(b);
      const bid = o && str(o.id);
      if (!o || !bid) return [];
      const relation = str(o.relation) ?? (i === 0 ? 'titulaire' : 'enfant');
      return [
        {
          id: bid,
          fullName: str(o.fullName) ?? '',
          relation: (RELATIONS.has(relation) ? relation : 'enfant') as 'titulaire',
          coverageRateBps: bps(Math.min(10_000, int(o.coverageRateBps ?? defaultRate))),
        },
      ];
    }),
    enrolment: e
      ? {
          source: str(e.source) === 'manual' ? 'manual' : 'photo',
          submittedAt: date(e.submittedAt) ?? date(e.createdAt) ?? new Date(),
          decidedAt: date(e.decidedAt),
          decidedBy: str(e.decidedBy),
          refusalReason: str(e.reason) ?? str(e.refusalReason),
          reading: str(m.holderName)
            ? {
                lastName: str(m.holderName)!.split(' ')[0] ?? '',
                firstName: str(m.holderName)!.split(' ').slice(1).join(' '),
                insurerName: str(insurer?.name) ?? '',
                companyName: str(m.companyName),
                memberNumber: str(m.memberNumber) ?? '',
                validUntil: date(m.validUntil),
                confidence: Object.values(obj(e.confidence) ?? {}).includes('basse') ? 'basse' : 'haute',
                lowConfidenceFields: Object.entries(obj(e.confidence) ?? {})
                  .filter(([, v]) => v === 'basse')
                  .map(([k]) => k),
              }
            : undefined,
        }
      : undefined,
  };
}

/* ---------------------------------------------------------------- network */

const DAYS: Record<string, 0 | 1 | 2 | 3 | 4 | 5 | 6> = { dim: 0, lun: 1, mar: 2, mer: 3, jeu: 4, ven: 5, sam: 6 };

function hours(raw: unknown): WeeklyHours {
  const out: WeeklyHours = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
  for (const [day, value] of Object.entries(obj(raw) ?? {})) {
    const i = DAYS[day];
    if (i === undefined || typeof value !== 'string') continue;
    for (const range of value.split(',')) {
      const [open, close] = range.trim().split('-');
      if (open && close) out[i].push({ open, close });
    }
  }
  return out;
}

export function toEstablishment(raw: unknown, insurerId: string): PartnerEstablishment | null {
  const e = obj(raw);
  const id = e && str(e.id);
  if (!e || !id) return null;
  const loc = obj(e.location) ?? e;
  const kind = str(e.kind);
  return {
    id,
    kind: kind === 'hopital' || kind === 'clinique' ? kind : 'pharmacie',
    name: str(e.name) ?? id,
    commune: str(e.commune) ?? '',
    address: str(e.address) ?? '',
    location: { latitude: num(loc.lat) ?? 0, longitude: num(loc.lng) ?? 0 },
    phone: str(e.phone) ?? '',
    specialties: arr(e.specialties).filter((s): s is string => typeof s === 'string'),
    hours: hours(e.weeklyHours),
    onDutyUntil: date(e.onDutyUntil),
    insurerIds: e.inNetwork === true ? [insurerId] : [],
  };
}

/* ----------------------------------------------------------------- claims */

const CLAIM_STATUSES = new Set(['a_soumettre', 'soumise', 'validee', 'rejetee', 'payee']);

function toLine(raw: unknown): QuoteLine | null {
  const l = obj(raw);
  const id = l && str(l.id);
  if (!l || !id) return null;
  const status = str(l.authorisationStatus);
  return {
    id,
    label: str(l.name) ?? str(l.label) ?? '',
    catalogueItemId: str(l.catalogueItemId),
    quantity: Math.max(1, int(l.quantity)),
    unitPrice: money(l.unitPrice),
    coverageRate: bps(l.covered === false || status === 'refusee' ? 0 : Math.min(10_000, int(l.coverageRateBps))),
    requiresPriorAuthorisation: l.requiresPriorAuthorisation === true || undefined,
    authorisationNumber: status === 'accordee' ? (str(l.authorisationNumber) ?? 'accordée') : undefined,
    refusedByPatient: l.refused === true || undefined,
  };
}

function handoverKind(proofKind: string | undefined): HandoverKind | undefined {
  if (proofKind === 'scan') return 'scan_livraison';
  if (proofKind === 'qr') return 'qr';
  if (proofKind === 'otp') return 'code_comptoir';
  return undefined;
}

/** `FAC-DOC-…` → `DOC-…`: the portal keys a pharmacy claim by its order. */
const orderIdOf = (claimId: string) => claimId.replace(/^FAC-/, '');

export function toClaimRecord(raw: unknown, insurerId: string): ClaimRecord | null {
  const c = obj(raw);
  const claimId = c && (str(c.id) ?? str(c.claimId));
  if (!c || !claimId) return null;
  const member = obj(c.member) ?? {};
  const beneficiary = obj(c.beneficiary) ?? {};
  const pharmacy = obj(c.pharmacy) ?? obj(c.establishment) ?? {};
  const pharmacyLoc = obj(pharmacy.location) ?? pharmacy;
  const proof = obj(c.proof) ?? obj(c.proofOfDelivery);
  const payment = obj(c.patientPayment) ?? obj(c.payment) ?? {};
  const batch = obj(c.batch) ?? obj(c.reimbursementBatch);
  const status = str(c.status) ?? str(c.claimStatus) ?? 'soumise';
  const proofLoc = obj(proof?.location) ?? {};
  const variance = num(proof?.varianceMetres) ?? num(c.varianceMetres);
  const submittedAt = date(c.submittedAt) ?? date(c.createdAt) ?? new Date();
  return {
    id: publicOrderId(str(c.orderId) ?? orderIdOf(claimId)),
    insurerId,
    memberId: str(c.memberId) ?? str(member.id) ?? '',
    beneficiaryId: str(c.beneficiaryId) ?? str(beneficiary.id) ?? '',
    companyId: str(c.companyId) ?? str(obj(member.company)?.id),
    claimStatus: (CLAIM_STATUSES.has(status) ? status : 'soumise') as ClaimRecord['claimStatus'],
    pharmacy: {
      id: str(pharmacy.id) ?? '',
      name: str(pharmacy.name) ?? '',
      location: { latitude: num(pharmacyLoc.lat) ?? 0, longitude: num(pharmacyLoc.lng) ?? 0 },
      addressDescription: str(pharmacy.address) ?? '',
    },
    // Served by an authenticated endpoint; `PrescriptionImage` fetches it with
    // the token. An e-prescription has no image: the tile then says so.
    prescriptionImageUris: c.hasPrescriptionImage === false
      ? []
      : [`backend:/insurer/claims/${encodeURIComponent(claimId)}/prescription-image`],
    dispensedLines: arr(c.lines).flatMap((l) => toLine(l) ?? []),
    amountClaimed: money(c.amountClaimed ?? c.insurerShare ?? c.amount),
    amountApproved: num(c.amountApproved) !== undefined ? money(c.amountApproved) : undefined,
    rejectionCode: str(c.rejectionCode) as RejectionCode | undefined,
    member: {
      fullName: str(beneficiary.fullName) ?? str(member.fullName) ?? str(c.memberName) ?? '',
      policyNumber: str(member.policyNumber) ?? '',
      memberNumber: str(member.memberNumber) ?? '',
    },
    patientPaymentProof: {
      reference: str(payment.reference) ?? '',
      amount: money(payment.amount ?? c.patientShare),
      confirmedAt: date(payment.confirmedAt) ?? submittedAt,
    },
    proofOfDelivery: proof
      ? {
          scannedAt: date(proof.at) ?? date(proof.scannedAt) ?? submittedAt,
          location: { latitude: num(proofLoc.lat) ?? 0, longitude: num(proofLoc.lng) ?? 0 },
          courierId: str(proof.courierId) ?? str(proof.by) ?? '',
          capturedOffline: proof.capturedOffline === true,
          locationVariance: variance !== undefined ? { metres: variance } : undefined,
        }
      : undefined,
    handoverKind: handoverKind(str(proof?.kind)),
    reimbursementBatch: batch && str(batch.reference)
      ? { reference: str(batch.reference)!, paidAt: date(batch.paidAt) ?? new Date() }
      : undefined,
    prescriptionFingerprint: str(c.prescriptionFingerprint) ?? claimId,
    voucherId: str(c.voucherId),
    submittedAt,
    decidedAt: date(c.decidedAt),
    decidedBy: str(c.decidedBy),
    // Never shown to the insurer; required by the record type only.
    patientPhone: '',
  };
}

/** A pending accord (`GET /insurer/authorisations`): an order not yet a claim. */
function toPendingAuthorisation(raw: unknown, insurerId: string): ClaimRecord | null {
  const a = obj(raw);
  if (!a) return null;
  const orderId = str(a.orderId) ?? str(a.id);
  if (!orderId) return null;
  const record = toClaimRecord({ ...a, id: orderId, status: 'a_soumettre' }, insurerId);
  return record;
}

export function toVoucherRecord(raw: unknown): VoucherRecord | null {
  const v = obj(raw);
  const voucher = obj(v?.voucher) ?? v;
  const id = voucher && (str(voucher.voucherId) ?? str(voucher.id)?.replace(/^FAC-/, ''));
  if (!v || !voucher || !id) return null;
  const status = str(v.status) ?? 'soumise';
  const batch = obj(v.batch);
  return {
    id,
    memberId: str(voucher.memberId) ?? str(obj(v.member)?.id) ?? '',
    beneficiaryId: str(voucher.beneficiaryId) ?? str(obj(v.beneficiary)?.id) ?? '',
    establishmentId: str(voucher.establishmentId) ?? str(obj(v.establishment)?.id) ?? '',
    act: str(voucher.actLabel) ?? str(voucher.act) ?? '',
    tariff: money(voucher.tariff),
    insurerShare: money(voucher.insurerShare ?? v.amountClaimed),
    patientShare: money(voucher.patientShare),
    issuedAt: date(voucher.issuedAt) ?? date(v.submittedAt) ?? new Date(),
    // A claim exists only for a used voucher.
    status: 'utilise',
    amountApproved: num(v.amountApproved) !== undefined ? money(v.amountApproved) : status === 'validee' || status === 'payee' ? money(voucher.insurerShare ?? v.amountClaimed) : undefined,
    rejectionCode: str(v.rejectionCode) as RejectionCode | undefined,
    decidedAt: date(v.decidedAt),
    decidedBy: str(v.decidedBy),
    reimbursementBatch: batch && str(batch.reference) ? { reference: str(batch.reference)!, paidAt: date(batch.paidAt) ?? new Date() } : undefined,
  };
}

function toBatch(raw: unknown, insurerId: string): ReimbursementBatch | null {
  const b = obj(raw);
  const reference = b && (str(b.reference) ?? str(b.id));
  if (!b || !reference) return null;
  const payee = obj(b.payee) ?? obj(b.pharmacy) ?? obj(b.establishment) ?? {};
  return {
    reference,
    insurerId,
    payeeId: str(b.payeeId) ?? str(b.pharmacyId) ?? str(b.establishmentId) ?? str(payee.id) ?? '',
    payeeKind: str(b.establishmentId) || str(b.payeeKind) === 'etablissement' ? 'etablissement' : 'pharmacie',
    payeeName: str(b.payeeName) ?? str(payee.name) ?? '',
    claimIds: arr(b.claimIds).filter((s): s is string => typeof s === 'string').map(orderIdOf),
    total: money(b.total ?? b.amount),
    paidAt: date(b.paidAt) ?? date(b.createdAt) ?? new Date(),
    generatedBy: str(b.generatedBy) ?? str(b.createdBy) ?? '',
  };
}

/** The server's alerts, with the local id the portal's alert screen uses. */
export type ServerAlert = { serverId: string; signalId: string; reviewed?: AlertReview };

function toServerAlert(raw: unknown): ServerAlert | null {
  const a = obj(raw);
  const serverId = a && str(a.id);
  if (!a || !serverId) return null;
  const kind = (str(a.kind) ?? 'doublon_ordonnance') as FraudSignalKind;
  const claimIds = arr(a.claimIds).filter((s): s is string => typeof s === 'string').map(orderIdOf);
  const id = signalId({ kind, claimIds });
  const reviewedAt = date(a.reviewedAt);
  return {
    serverId,
    signalId: id,
    reviewed: reviewedAt
      ? { signalId: id, kind, claimIds, reviewedBy: str(a.reviewedBy) ?? '', reviewedAt }
      : undefined,
  };
}

/* ------------------------------------------------------------------- load */

async function optional<T>(p: Promise<T>, fallback: T): Promise<T> {
  try {
    return await p;
  } catch {
    return fallback;
  }
}

export type LoadedState = { state: InsurerState; alerts: ServerAlert[]; rejectionCodes: { code: string; label: string }[] };

/** Everything the portal reads, in one pass. The insurer is the token's. */
export async function loadInsurerState(insurerId: string): Promise<LoadedState> {
  const { http } = backend;
  const [members, enrolments, companies, network, claims, authorisations, batches, alerts, codes] = await Promise.all([
    getAllPages(http, '/insurer/members', { max: 1000 }),
    optional(http.get<unknown>('/insurer/enrolments'), []),
    optional(http.get<unknown>('/insurer/companies'), []),
    optional(http.get<unknown>('/insurer/network'), []),
    getAllPages(http, '/insurer/claims', { max: 1000 }),
    optional(http.get<unknown>('/insurer/authorisations'), []),
    optional(http.get<unknown>('/insurer/batches'), []),
    optional(http.get<unknown>('/insurer/alerts', { query: { includeReviewed: true } }), []),
    optional(http.get<unknown>('/insurer/claims/rejection-codes'), []),
  ]);

  const enrolmentByMember = new Map<string, Loose>();
  for (const e of arr(enrolments)) {
    const o = obj(e);
    const id = o && (str(o.memberId) ?? str(o.id));
    if (o && id) enrolmentByMember.set(id, o);
  }
  const memberRows = arr(members);
  // A pending enrolment may not be in the member list yet.
  for (const [id, e] of enrolmentByMember) {
    if (!memberRows.some((m) => (obj(m)?.id ?? obj(m)?.memberId) === id)) memberRows.push({ ...e, id });
  }

  const allClaims = arr(claims);
  const isVoucherClaim = (c: unknown) => {
    const o = obj(c);
    return !!o && (str(o.source) === 'etablissement' || !!str(o.voucherId) || /^FAC-BON/.test(str(o.id) ?? ''));
  };
  const serverAlerts = arr(alerts).flatMap((a) => toServerAlert(a) ?? []);

  return {
    state: {
      members: memberRows.flatMap((m) => {
        const id = str(obj(m)?.id) ?? str(obj(m)?.memberId) ?? '';
        return toMemberRecord(m, enrolmentByMember.get(id)) ?? [];
      }),
      companies: arr(companies).flatMap((c): Company[] => {
        const o = obj(c);
        const id = o && str(o.id);
        return o && id ? [{ id, insurerId, name: str(o.name) ?? id, sector: str(o.sector) ?? '' }] : [];
      }),
      claims: [
        ...allClaims.filter((c) => !isVoucherClaim(c)).flatMap((c) => toClaimRecord(c, insurerId) ?? []),
        ...arr(authorisations).flatMap((a) => toPendingAuthorisation(a, insurerId) ?? []),
      ],
      vouchers: allClaims.filter(isVoucherClaim).flatMap((v) => toVoucherRecord(v) ?? []),
      network: arr(network).flatMap((e) => toEstablishment(e, insurerId) ?? []),
      batches: arr(batches).flatMap((b) => toBatch(b, insurerId) ?? []),
      alertReviews: serverAlerts.flatMap((a) => (a.reviewed ? [a.reviewed] : [])),
    },
    alerts: serverAlerts,
    rejectionCodes: arr(codes).flatMap((c) => {
      const o = obj(c);
      const code = o ? str(o.code) : str(c);
      return code ? [{ code, label: (o && str(o.label)) ?? code }] : [];
    }),
  };
}
