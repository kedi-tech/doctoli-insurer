/**
 * The insurer's writes, as pure functions over a scoped state.
 *
 * Each takes the current state and returns either a new state (the old one is
 * never mutated) or a typed refusal in French. Business refusals are results,
 * not exceptions: the portal shows the reason as it is, and a thrown error is
 * reserved for bugs.
 *
 * The state is already cut to the signed-in insurer (`scopeState`), so an id
 * belonging to another insurer is simply "introuvable".
 *
 * Two rules from CDC-7 live here rather than in a screen:
 * - nothing is validated or paid without proof of delivery;
 * - fraud signals never decide anything: no function below reads them.
 */

import type { PublicOrderId } from '@doctoli/domain/dto';
import { addGnf, gnf, NOT_COVERED, splitCovered, type Gnf } from '@doctoli/domain/money';
import type { QuoteLineId } from '@doctoli/domain/quote';

import {
  canDecide,
  canSettle,
  canVerifyRights,
  type InsurerRole,
  type Permission,
} from '@/lib/domain/permissions';
import {
  REJECTION_CODES,
  type ClaimRecord,
  type InsurerClaim,
  type InsurerState,
  type MemberRecord,
  type Refusal,
  type RejectionCode,
  type VoucherRecord,
} from '@/lib/domain/types';
import { dueFor, nextBatchReference, payeeName } from '@/lib/domain/settlement';
import { hasPendingAuthorisation, hasProofOfDelivery, toClaimView } from '@/lib/domain/views';

/** Ruling B: shown on the claim screen and returned here, word for word. */
export const PENDING_AUTHORISATION_REFUSAL = 'Une autorisation préalable est encore en attente sur cette réclamation.';

/** Who acted and when; both default so tests and callers can omit them. */
export type ActionContext = { now?: Date; actorName?: string };

function refuse(reason: string): Refusal {
  return { ok: false, reason };
}

function denied(permission: Permission): Refusal | null {
  return permission.allowed ? null : refuse(permission.reason);
}

function replaceClaim(state: InsurerState, next: ClaimRecord): InsurerState {
  return { ...state, claims: state.claims.map((c) => (c.id === next.id ? next : c)) };
}


/* ------------------------------------------------------------ decideClaim */

export type ClaimDecision = { approved: boolean; amount?: Gnf; rejectionCode?: string };

export const VOUCHER_NOT_USED = 'Ce bon n’a pas encore été utilisé : aucune preuve de soins, décision impossible.';

type ClaimResult = { ok: true; state: InsurerState; claim: InsurerClaim } | Refusal;
type VoucherResult = { ok: true; state: InsurerState; voucher: VoucherRecord } | Refusal;

function checkAmount(requested: number | undefined, claimed: Gnf): Refusal | Gnf {
  const amount = requested ?? claimed;
  if (!Number.isInteger(amount) || amount <= 0) {
    return refuse('Le montant validé doit être un nombre entier positif de francs.');
  }
  if (amount > claimed) return refuse('Le montant validé ne peut pas dépasser le montant réclamé.');
  return gnf(amount);
}

function checkCode(raw: string | undefined): Refusal | RejectionCode {
  const code = raw?.trim();
  if (!code) return refuse('Un motif de rejet est obligatoire.');
  if (!(code in REJECTION_CODES)) return refuse('Motif de rejet inconnu.');
  return code as RejectionCode;
}

const isRefusal = (x: unknown): x is Refusal => typeof x === 'object' && x !== null && (x as Refusal).ok === false;

/**
 * An establishment's claim: a used care voucher. Same rules as an invoice —
 * only an undecided one is decided, the amount can only go down, a rejection
 * needs a code — with `utilise` standing as its proof that care was given.
 */
function decideVoucher(
  state: InsurerState,
  voucher: VoucherRecord,
  decision: ClaimDecision,
  ctx: ActionContext,
): VoucherResult {
  if (voucher.status === 'annule') return refuse('Réclamation introuvable.');
  if (voucher.status === 'emis') return refuse(VOUCHER_NOT_USED);
  if (voucher.amountApproved !== undefined || voucher.rejectionCode || voucher.reimbursementBatch) {
    return refuse('Cette réclamation a déjà été traitée.');
  }
  const now = ctx.now ?? new Date();
  const decidedBy = ctx.actorName ?? 'Assureur';
  let next: VoucherRecord;
  if (decision.approved) {
    const amount = checkAmount(decision.amount, voucher.insurerShare);
    if (isRefusal(amount)) return amount;
    next = { ...voucher, amountApproved: amount, decidedAt: now, decidedBy };
  } else {
    const code = checkCode(decision.rejectionCode);
    if (isRefusal(code)) return code;
    next = { ...voucher, rejectionCode: code, decidedAt: now, decidedBy };
  }
  return {
    ok: true,
    state: { ...state, vouchers: state.vouchers.map((v) => (v.id === next.id ? next : v)) },
    voucher: next,
  };
}

/**
 * Validates or rejects a claim: a pharmacy invoice (`DOC-…`) or an
 * establishment's used care voucher (`bon-…`).
 */
export function decideClaim(
  state: InsurerState,
  id: PublicOrderId,
  decision: ClaimDecision,
  actorRole: InsurerRole,
  ctx?: ActionContext,
): ClaimResult;
export function decideClaim(
  state: InsurerState,
  id: string,
  decision: ClaimDecision,
  actorRole: InsurerRole,
  ctx?: ActionContext,
): ClaimResult | VoucherResult;
export function decideClaim(
  state: InsurerState,
  id: string,
  decision: ClaimDecision,
  actorRole: InsurerRole,
  ctx: ActionContext = {},
): ClaimResult | VoucherResult {
  const notAllowed = denied(canDecide(actorRole));
  if (notAllowed) return notAllowed;

  const claim = state.claims.find((c) => c.id === id);
  if (!claim) {
    const voucher = state.vouchers.find((v) => v.id === id);
    return voucher ? decideVoucher(state, voucher, decision, ctx) : refuse('Réclamation introuvable.');
  }
  if (claim.claimStatus === 'a_soumettre') {
    return refuse('Cette réclamation n’a pas encore été soumise par la pharmacie.');
  }
  if (claim.claimStatus !== 'soumise') return refuse('Cette réclamation a déjà été traitée.');

  const now = ctx.now ?? new Date();
  const decidedBy = ctx.actorName ?? 'Assureur';
  let next: ClaimRecord;

  if (decision.approved) {
    // The amount is not settled while the insurer still owes an answer on a line.
    if (hasPendingAuthorisation(claim)) return refuse(PENDING_AUTHORISATION_REFUSAL);
    const amount = checkAmount(decision.amount, claim.amountClaimed);
    if (isRefusal(amount)) return amount;
    if (!hasProofOfDelivery(claim)) {
      return refuse('Preuve de délivrance manquante : la réclamation ne peut pas être validée.');
    }
    next = { ...claim, claimStatus: 'validee', amountApproved: amount, decidedAt: now, decidedBy };
    delete next.rejectionCode;
  } else {
    const code = checkCode(decision.rejectionCode);
    if (isRefusal(code)) return code;
    next = { ...claim, claimStatus: 'rejetee', rejectionCode: code, decidedAt: now, decidedBy };
    delete next.amountApproved;
  }

  return { ok: true, state: replaceClaim(state, next), claim: toClaimView(next) };
}

/* -------------------------------------------------------- bordereau batch */

/**
 * Settles everything due to one payee in one bordereau: a pharmacy's
 * validated invoices, or an establishment's validated care vouchers.
 * Simulated: no money moves, the claims are only marked paid.
 */
export function generateReimbursementBatch(
  state: InsurerState,
  payeeId: string,
  actorRole: InsurerRole,
  ctx: ActionContext = {},
): { ok: true; state: InsurerState; batch: { reference: string; total: Gnf } } | Refusal {
  const notAllowed = denied(canSettle(actorRole));
  if (notAllowed) return notAllowed;

  // Proof of delivery is checked again here (inside `dueFor`): validation
  // required it, and a record that lost it since must still not be paid.
  const due = dueFor(state, payeeId);
  if (due.claims.length + due.vouchers.length === 0) return refuse('Aucune réclamation validée à régler.');

  const now = ctx.now ?? new Date();
  const reference = nextBatchReference(state.batches, now);
  const paid = { reference, paidAt: now };
  const total = addGnf(
    ...due.claims.map((c) => c.amountApproved ?? c.amountClaimed),
    ...due.vouchers.map((v) => v.amountApproved ?? v.insurerShare),
  );
  const claimIds = new Set<string>(due.claims.map((c) => c.id));
  const voucherIds = new Set(due.vouchers.map((v) => v.id));
  // A voucher names its member, not its insurer: a bordereau is never issued
  // for an insurer it cannot name.
  const insurerId =
    due.claims[0]?.insurerId ?? state.members.find((m) => m.id === due.vouchers[0]?.memberId)?.insurerId;
  if (!insurerId) return refuse('Assureur introuvable pour ce bordereau.');

  const next: InsurerState = {
    ...state,
    claims: state.claims.map((c) =>
      claimIds.has(c.id) ? { ...c, claimStatus: 'payee', reimbursementBatch: { ...paid } } : c,
    ),
    vouchers: state.vouchers.map((v) => (voucherIds.has(v.id) ? { ...v, reimbursementBatch: { ...paid } } : v)),
    batches: [
      ...state.batches,
      {
        reference,
        insurerId,
        payeeId,
        payeeKind: due.claims.length > 0 ? 'pharmacie' : 'etablissement',
        payeeName: payeeName(state, payeeId),
        claimIds: [...due.claims.map((c) => c.id), ...due.vouchers.map((v) => v.id)],
        total,
        paidAt: now,
        generatedBy: ctx.actorName ?? 'Assureur',
      },
    ],
  };
  return { ok: true, state: next, batch: { reference, total } };
}

/* -------------------------------------------------------- verifyEnrolment */

export function verifyEnrolment(
  state: InsurerState,
  memberId: string,
  decision: { approved: boolean; reason?: string },
  actorRole: InsurerRole,
  ctx: ActionContext = {},
): { ok: true; state: InsurerState; member: MemberRecord } | Refusal {
  const notAllowed = denied(canVerifyRights(actorRole));
  if (notAllowed) return notAllowed;

  const member = state.members.find((m) => m.id === memberId);
  if (!member) return refuse('Assuré introuvable.');
  if (member.status !== 'en_attente') return refuse('Cette adhésion a déjà été traitée.');

  const reason = decision.reason?.trim();
  if (!decision.approved && !reason) return refuse('Un motif de refus est obligatoire.');

  const now = ctx.now ?? new Date();
  const enrolment = {
    source: member.enrolment?.source ?? 'manual',
    submittedAt: member.enrolment?.submittedAt ?? now,
    ...(member.enrolment?.reading ? { reading: member.enrolment.reading } : {}),
    decidedAt: now,
    decidedBy: ctx.actorName ?? 'Assureur',
    ...(decision.approved ? {} : { refusalReason: reason }),
  };
  const next: MemberRecord = {
    ...member,
    status: decision.approved ? 'verifie' : 'refuse',
    enrolment,
  };
  return {
    ok: true,
    state: { ...state, members: state.members.map((m) => (m.id === memberId ? next : m)) },
    member: next,
  };
}

/* ---------------------------------------------------- decideAuthorisation */

/**
 * The insurer's answer on one line needing accord préalable, per the shared
 * `InsurerApi.decideAuthorisation`. Approving records the authorisation
 * number on the line; refusing takes the line out of coverage, so the claim
 * amount drops to what the insurer still owes.
 */
export function decideAuthorisation(
  state: InsurerState,
  id: PublicOrderId,
  lineId: QuoteLineId,
  decision: { approved: boolean; reason?: string; authorisationNumber?: string },
  actorRole: InsurerRole,
  ctx: ActionContext = {},
): { ok: true; state: InsurerState; claim: InsurerClaim } | Refusal {
  const notAllowed = denied(canVerifyRights(actorRole));
  if (notAllowed) return notAllowed;

  const claim = state.claims.find((c) => c.id === id);
  if (!claim) return refuse('Réclamation introuvable.');
  // Ruling B: an accord préalable is answered before the claim is decided, never after.
  if (claim.claimStatus !== 'a_soumettre' && claim.claimStatus !== 'soumise') {
    return refuse('Cette réclamation a déjà été traitée.');
  }
  const line = claim.dispensedLines.find((l) => l.id === lineId);
  if (!line) return refuse('Ligne introuvable.');
  if (!line.requiresPriorAuthorisation) return refuse('Cette ligne ne demande pas d’accord préalable.');
  if (line.authorisationNumber || claim.authorisations?.[lineId]) {
    return refuse('Cet accord préalable a déjà été décidé.');
  }

  const number = decision.authorisationNumber?.trim();
  const reason = decision.reason?.trim();
  if (decision.approved && !number) return refuse('Un numéro d’accord est obligatoire pour autoriser.');
  if (!decision.approved && !reason) return refuse('Un motif est obligatoire pour refuser l’accord préalable.');

  const now = ctx.now ?? new Date();
  const lines = claim.dispensedLines.map((l) =>
    l.id !== lineId
      ? l
      : decision.approved
        ? { ...l, authorisationNumber: number }
        : { ...l, coverageRate: NOT_COVERED },
  );
  const amountClaimed = addGnf(
    ...lines
      .filter((l) => !l.refusedByPatient)
      .map((l) => splitCovered(gnf(l.unitPrice * l.quantity), l.coverageRate).insurer),
  );
  const next: ClaimRecord = {
    ...claim,
    dispensedLines: lines,
    amountClaimed,
    authorisations: {
      ...claim.authorisations,
      [lineId]: {
        approved: decision.approved,
        ...(decision.approved ? { authorisationNumber: number } : { reason }),
        decidedAt: now,
        decidedBy: ctx.actorName ?? 'Assureur',
      },
    },
  };
  return { ok: true, state: replaceClaim(state, next), claim: toClaimView(next) };
}
