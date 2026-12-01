/**
 * What is owed, to whom, and what has been paid: the pure reads behind the
 * Bordereaux screen and `generateReimbursementBatch`.
 *
 * A payee is a pharmacy (its `validee` invoices, each with a usable proof of
 * delivery) or an establishment (its used care vouchers that an insurer agent
 * has validated). Nothing is paid without that decision. A settled invoice is
 * `payee`; a settled voucher carries its bordereau.
 */

import { addGnf, type Gnf } from '@doctoli/domain/money';

import type { ClaimRecord, InsurerState, PayeeKind, ReimbursementBatch, VoucherRecord } from '@/lib/domain/types';
import { hasProofOfDelivery } from '@/lib/domain/views';

/** The validated invoices and validated vouchers of one payee not yet in a bordereau. */
export function dueFor(state: InsurerState, payeeId: string): { claims: ClaimRecord[]; vouchers: VoucherRecord[] } {
  return {
    claims: state.claims.filter(
      (c) => c.pharmacy.id === payeeId && c.claimStatus === 'validee' && hasProofOfDelivery(c),
    ),
    vouchers: state.vouchers.filter(
      (v) =>
        v.establishmentId === payeeId &&
        v.status === 'utilise' &&
        v.amountApproved !== undefined &&
        !v.rejectionCode &&
        !v.reimbursementBatch,
    ),
  };
}

export type PayeeDue = {
  payeeId: string;
  payeeName: string;
  payeeKind: PayeeKind;
  total: Gnf;
  claimCount: number;
};

export function payeeName(state: InsurerState, payeeId: string): string {
  return (
    state.network.find((e) => e.id === payeeId)?.name ??
    state.claims.find((c) => c.pharmacy.id === payeeId)?.pharmacy.name ??
    payeeId
  );
}

/** One row per payee with something to settle; pharmacies first, then by name. */
export function settlementDue(state: InsurerState): PayeeDue[] {
  const ids = new Set<string>([
    ...state.claims.map((c) => c.pharmacy.id),
    ...state.vouchers.map((v) => v.establishmentId),
  ]);
  const rows: PayeeDue[] = [];
  for (const payeeId of ids) {
    const { claims, vouchers } = dueFor(state, payeeId);
    const count = claims.length + vouchers.length;
    if (count === 0) continue;
    rows.push({
      payeeId,
      payeeName: payeeName(state, payeeId),
      payeeKind: claims.length > 0 ? 'pharmacie' : 'etablissement',
      total: addGnf(...claims.map((c) => c.amountApproved ?? c.amountClaimed), ...vouchers.map((v) => v.amountApproved ?? v.insurerShare)),
      claimCount: count,
    });
  }
  return rows.sort(
    (a, b) =>
      (a.payeeKind === b.payeeKind ? 0 : a.payeeKind === 'pharmacie' ? -1 : 1) ||
      a.payeeName.localeCompare(b.payeeName, 'fr'),
  );
}

/**
 * `BRD-AAAAMMJJ-NNN`, NNN one above the highest number already used that day.
 * Counting the batches instead repeats a reference as soon as the list is
 * filtered or a day's numbering does not start at one.
 */
export function nextBatchReference(batches: readonly Pick<ReimbursementBatch, 'reference'>[], now: Date): string {
  const prefix = `BRD-${now.toISOString().slice(0, 10).replace(/-/g, '')}-`;
  const highest = batches
    .filter((b) => b.reference.startsWith(prefix))
    .map((b) => Number.parseInt(b.reference.slice(prefix.length), 10))
    .filter((n) => Number.isInteger(n))
    .reduce((max, n) => Math.max(max, n), 0);
  return `${prefix}${String(highest + 1).padStart(3, '0')}`;
}

export type BatchRow = {
  reference: string;
  payeeName: string;
  payeeKind: PayeeKind;
  total: Gnf;
  claimCount: number;
  paidAt: Date;
  generatedBy: string;
};

/** The bordereau history, newest first. */
export function batchRows(state: InsurerState): BatchRow[] {
  return state.batches
    .map((b) => ({
      reference: b.reference,
      payeeName: b.payeeName,
      payeeKind: b.payeeKind,
      total: b.total,
      claimCount: b.claimIds.length,
      paidAt: b.paidAt,
      generatedBy: b.generatedBy,
    }))
    .sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime() || b.reference.localeCompare(a.reference));
}
