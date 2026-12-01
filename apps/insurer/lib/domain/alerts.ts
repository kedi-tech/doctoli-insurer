/**
 * Fraud alerts: grouping for the Alertes screen and the "examinée" state.
 *
 * A signal has no id of its own in the shared domain, so one is derived from
 * what makes it the same case: its kind and its claims. Sorting the claim ids
 * makes the id independent of the order `detectFraud` happens to list them in.
 * If a later claim joins the case (a fifth claim in the same week), the id
 * changes and the signal is open again: there is something new to look at.
 *
 * Reviewing is a note on the alert, never a decision: nothing here touches a
 * claim's status, and `decideClaim` does not read this state (CDC-7 EF-5.3).
 */

import { fraudLabel, type FraudSignal, type FraudSignalKind } from '@doctoli/domain/fraud';

import { canDecide, type InsurerRole } from '@/lib/domain/permissions';
import type { AlertReview, InsurerState, Refusal } from '@/lib/domain/types';
import { fraudSignals } from '@/lib/domain/views';

const KIND_ORDER: readonly FraudSignalKind[] = [
  'doublon_ordonnance',
  'multi_pharmacies',
  'plafond_depasse',
  'ecart_position',
  'frequence_anormale',
];

export function signalId(signal: Pick<FraudSignal, 'kind' | 'claimIds'>): string {
  return `${signal.kind}:${[...signal.claimIds].sort().join('+')}`;
}

export type AlertSignal = { id: string; kind: FraudSignalKind; claimIds: string[]; memberId: string };

export type AlertGroup = { kind: FraudSignalKind; label: string; count: number; signals: AlertSignal[] };

export type ReviewedAlert = AlertSignal & { label: string; reviewedBy: string; reviewedAt: Date };

/**
 * Open signals grouped by kind (in the shared order), and the reviewed ones
 * with who and when. A review whose signal no longer fires is not shown.
 */
export function groupAlerts(
  signals: readonly FraudSignal[],
  reviews: readonly AlertReview[],
): { open: AlertGroup[]; reviewed: ReviewedAlert[] } {
  const byId = new Map(reviews.map((r) => [r.signalId, r]));
  const open = new Map<FraudSignalKind, AlertSignal[]>();
  const reviewed: ReviewedAlert[] = [];
  for (const s of signals) {
    const item: AlertSignal = { id: signalId(s), kind: s.kind, claimIds: [...s.claimIds].sort(), memberId: s.memberId };
    const review = byId.get(item.id);
    if (review) {
      reviewed.push({ ...item, label: fraudLabel(s.kind), reviewedBy: review.reviewedBy, reviewedAt: review.reviewedAt });
    } else {
      open.set(s.kind, [...(open.get(s.kind) ?? []), item]);
    }
  }
  return {
    open: KIND_ORDER.filter((k) => open.has(k)).map((kind) => {
      const list = open.get(kind)!;
      return { kind, label: fraudLabel(kind), count: list.length, signals: list };
    }),
    reviewed: reviewed.sort((a, b) => b.reviewedAt.getTime() - a.reviewedAt.getTime()),
  };
}

/** Signals not yet marked as reviewed. */
export function openSignals(state: InsurerState): FraudSignal[] {
  const done = new Set(state.alertReviews.map((r) => r.signalId));
  return fraudSignals(state).filter((s) => !done.has(signalId(s)));
}

/** "Marquer comme examinée": both roles, once per signal. */
export function reviewAlert(
  state: InsurerState,
  id: string,
  actorRole: InsurerRole,
  ctx: { now?: Date; actorName?: string } = {},
): { ok: true; state: InsurerState } | Refusal {
  const permission = canDecide(actorRole);
  if (!permission.allowed) return { ok: false, reason: permission.reason };
  const signal = fraudSignals(state).find((s) => signalId(s) === id);
  if (!signal) return { ok: false, reason: 'Alerte introuvable.' };
  if (state.alertReviews.some((r) => r.signalId === id)) {
    return { ok: false, reason: 'Cette alerte a déjà été examinée.' };
  }
  const review: AlertReview = {
    signalId: id,
    kind: signal.kind,
    claimIds: [...signal.claimIds].sort(),
    reviewedBy: ctx.actorName ?? 'Assureur',
    reviewedAt: ctx.now ?? new Date(),
  };
  return { ok: true, state: { ...state, alertReviews: [...state.alertReviews, review] } };
}
