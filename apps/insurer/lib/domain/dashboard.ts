/**
 * Pure aggregations behind the dashboard, the companies screen and the
 * network switch. All amounts are integer GNF; months are 'YYYY-MM' in UTC.
 *
 * Consumption rule: a claim counts toward consumption when it is validee,
 * payee or soumise (the insurer owes it, has paid it, or is about to be asked
 * to). rejetee claims are excluded (nothing is owed), and so are a_soumettre
 * ones (not yet submitted by the pharmacy). A claim is placed in the month it
 * was submitted. Its insurer share is the approved amount when there is one,
 * otherwise the amount claimed.
 */

import { addGnf, gnf, type Gnf } from '@doctoli/domain/money';
import type { PartnerEstablishment } from '@doctoli/domain/network';
import { rightsAt } from '@doctoli/domain/coverage';

import { openSignals } from '@/lib/domain/alerts';
import { voucherClaimStatus } from '@/lib/domain/claims';
import { canManageNetwork, type InsurerRole } from '@/lib/domain/permissions';
import { settlementDue } from '@/lib/domain/settlement';
import type { ClaimRecord, InsurerState, Refusal } from '@/lib/domain/types';

export type Month = string; // 'YYYY-MM'

const COUNTED: ReadonlySet<ClaimRecord['claimStatus']> = new Set(['validee', 'payee', 'soumise']);

/** The 'YYYY-MM' of a date, in UTC. */
export function monthOf(date: Date): Month {
  return date.toISOString().slice(0, 7);
}

function shareOf(c: ClaimRecord): Gnf {
  return c.amountApproved ?? c.amountClaimed;
}

function claimsInMonth(state: InsurerState, month: Month): ClaimRecord[] {
  return state.claims.filter((c) => COUNTED.has(c.claimStatus) && monthOf(c.submittedAt) === month);
}

export type CompanyConsumption = {
  companyId: string;
  companyName: string;
  insurerShare: Gnf;
  claimCount: number;
  memberCount: number;
};

/** Consumption per company for a month, largest first. Companies without claims are not listed. */
export function consumptionByCompany(state: InsurerState, month: Month): CompanyConsumption[] {
  const byCompany = new Map<string, ClaimRecord[]>();
  for (const c of claimsInMonth(state, month)) {
    if (!c.companyId) continue;
    byCompany.set(c.companyId, [...(byCompany.get(c.companyId) ?? []), c]);
  }
  const rows: CompanyConsumption[] = [];
  for (const [companyId, claims] of byCompany) {
    const company = state.companies.find((x) => x.id === companyId);
    rows.push({
      companyId,
      companyName: company?.name ?? companyId,
      insurerShare: addGnf(...claims.map(shareOf)),
      claimCount: claims.length,
      memberCount: state.members.filter((m) => m.companyId === companyId).length,
    });
  }
  return rows.sort((a, b) => b.insurerShare - a.insurerShare || a.companyName.localeCompare(b.companyName, 'fr'));
}

export type TopMember = {
  memberId: string;
  fullName: string;
  companyName: string;
  insurerShare: Gnf;
  /** Whole percent of the annual ceiling already consumed. */
  ceilingUsedPct: number;
};

export function topMembers(state: InsurerState, month: Month, n = 5): TopMember[] {
  const totals = new Map<string, Gnf[]>();
  for (const c of claimsInMonth(state, month)) {
    totals.set(c.memberId, [...(totals.get(c.memberId) ?? []), shareOf(c)]);
  }
  const rows: TopMember[] = [];
  for (const [memberId, shares] of totals) {
    const m = state.members.find((x) => x.id === memberId);
    if (!m) continue;
    rows.push({
      memberId,
      fullName: m.beneficiaries[0]?.fullName ?? m.memberNumber,
      companyName: m.companyName ?? '—',
      insurerShare: addGnf(...shares),
      ceilingUsedPct: m.annualCeiling > 0 ? Math.round((m.consumed / m.annualCeiling) * 100) : 0,
    });
  }
  return rows.sort((a, b) => b.insurerShare - a.insurerShare).slice(0, Math.max(0, n));
}

export type DashboardCounts = {
  claimsToProcess: number;
  openAlerts: number;
  amountToSettle: Gnf;
  activeMembers: number;
};

export function dashboardCounts(state: InsurerState, now: Date = new Date()): DashboardCounts {
  return {
    // Pharmacy invoices and used vouchers both wait for an agent's decision.
    claimsToProcess:
      state.claims.filter((c) => c.claimStatus === 'soumise').length +
      state.vouchers.filter((v) => voucherClaimStatus(v) === 'soumise').length,
    // A signal marked "examinée" on the Alertes screen is no longer open.
    openAlerts: openSignals(state).length,
    // What the Bordereaux screen would pay today: validated pharmacy invoices
    // with proof of delivery, and validated care vouchers not yet settled.
    amountToSettle: addGnf(...settlementDue(state).map((d) => d.total)),
    activeMembers: state.members.filter((m) => rightsAt(m, now) === 'verifie').length,
  };
}

/** Every month ('YYYY-MM') a counted claim was submitted in, oldest first. */
export function claimMonths(state: InsurerState): Month[] {
  return [...new Set(state.claims.filter((c) => COUNTED.has(c.claimStatus)).map((c) => monthOf(c.submittedAt)))].sort();
}

/* ----------------------------------------------------------------- network */

export type EstablishmentVolume = { count: number; share: Gnf };

/**
 * Claims and insurer share per establishment, for the network screen: a
 * pharmacy's counted invoices, an establishment's used vouchers not rejected.
 */
export function volumesByEstablishment(state: InsurerState): Record<string, EstablishmentVolume> {
  const out: Record<string, EstablishmentVolume> = {};
  const add = (id: string, share: Gnf) => {
    const v = out[id] ?? { count: 0, share: gnf(0) };
    out[id] = { count: v.count + 1, share: addGnf(v.share, share) };
  };
  for (const c of state.claims) if (COUNTED.has(c.claimStatus)) add(c.pharmacy.id, shareOf(c));
  for (const v of state.vouchers) {
    if (v.status === 'utilise' && !v.rejectionCode) add(v.establishmentId, v.amountApproved ?? v.insurerShare);
  }
  return out;
}

export function isInNetwork(e: PartnerEstablishment, insurerId: string): boolean {
  return e.insurerIds.includes(insurerId);
}

/**
 * Adds an establishment to, or removes it from, the insurer's network.
 * Administrator only. The establishment stays in the state either way, so a
 * removal can be undone. `insurerId` is the signed-in insurer (the scoped
 * state does not carry it by itself).
 */
export function setNetworkMembership(
  state: InsurerState,
  establishmentId: string,
  inNetwork: boolean,
  role: InsurerRole,
  ctx: { insurerId: string },
): { ok: true; state: InsurerState; establishment: PartnerEstablishment } | Refusal {
  const permission = canManageNetwork(role);
  if (!permission.allowed) return { ok: false, reason: permission.reason };
  const current = state.network.find((e) => e.id === establishmentId);
  if (!current) return { ok: false, reason: 'Établissement introuvable.' };

  const others = current.insurerIds.filter((id) => id !== ctx.insurerId);
  const next: PartnerEstablishment = {
    ...current,
    insurerIds: inNetwork ? [...others, ctx.insurerId] : others,
  };
  return {
    ok: true,
    state: { ...state, network: state.network.map((e) => (e.id === establishmentId ? next : e)) },
    establishment: next,
  };
}
