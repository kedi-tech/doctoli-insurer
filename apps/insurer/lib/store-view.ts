/**
 * Everything the store context hands to a screen, built from the scoped state
 * by one pure function so it can be tested under node (lib/store-view.test.ts).
 *
 * Ruling A: no `ClaimRecord` crosses this line. Claims leave as `toClaimView`
 * output (`claims`, `claimDetails`) or as purpose-built rows and aggregates
 * whose fields are picked one by one; the screens that used to aggregate raw
 * records (dashboard, companies, network) now read the aggregates here.
 * Members, companies, vouchers, the network and bordereaux carry no patient
 * contact data.
 */

import type { FraudSignal } from '@doctoli/domain/fraud';
import type { PartnerEstablishment } from '@doctoli/domain/network';

import { groupAlerts, type AlertGroup, type ReviewedAlert } from '@/lib/domain/alerts';
import {
  authorisationRows,
  claimDetail,
  claimRows,
  type AuthorisationRow,
  type ClaimDetail,
  type ClaimRow,
} from '@/lib/domain/claims';
import {
  claimMonths,
  consumptionByCompany,
  dashboardCounts,
  topMembers,
  volumesByEstablishment,
  type CompanyConsumption,
  type DashboardCounts,
  type EstablishmentVolume,
  type Month,
  type TopMember,
} from '@/lib/domain/dashboard';
import { batchRows, settlementDue, type BatchRow, type PayeeDue } from '@/lib/domain/settlement';
import type { Company, InsurerClaim, InsurerState, MemberRecord, VoucherRecord } from '@/lib/domain/types';
import { fraudSignals, listClaims } from '@/lib/domain/views';

export type StoreView = {
  members: MemberRecord[];
  companies: Company[];
  vouchers: VoucherRecord[];
  network: PartnerEstablishment[];
  /** Pharmacy claims as the insurer may see them. */
  claims: InsurerClaim[];
  /** Pharmacy claims and establishment vouchers, newest first, for the Réclamations list. */
  claimRows: ClaimRow[];
  /** By claim or voucher id. */
  claimDetails: Record<string, ClaimDetail>;
  authorisationRows: AuthorisationRow[];
  fraudSignals: FraudSignal[];
  alerts: { open: AlertGroup[]; reviewed: ReviewedAlert[] };
  dashboard: DashboardCounts;
  /** Months without claims are absent: read `?? []`. */
  consumptionByMonth: Record<Month, CompanyConsumption[]>;
  topMembersByMonth: Record<Month, TopMember[]>;
  volumesByEstablishment: Record<string, EstablishmentVolume>;
  settlementDue: PayeeDue[];
  batches: BatchRow[];
};

export function buildStoreView(state: InsurerState, now: Date = new Date()): StoreView {
  const signals = fraudSignals(state);
  const rows = claimRows(state, signals);
  const claimDetails: Record<string, ClaimDetail> = {};
  for (const r of rows) {
    const d = claimDetail(state, r.id, signals);
    if (d) claimDetails[r.id] = d;
  }
  const consumptionByMonth: Record<Month, CompanyConsumption[]> = {};
  const topMembersByMonth: Record<Month, TopMember[]> = {};
  for (const m of claimMonths(state)) {
    consumptionByMonth[m] = consumptionByCompany(state, m);
    topMembersByMonth[m] = topMembers(state, m);
  }
  return {
    members: state.members,
    companies: state.companies,
    vouchers: state.vouchers,
    network: state.network,
    claims: listClaims(state),
    claimRows: rows,
    claimDetails,
    authorisationRows: authorisationRows(state),
    fraudSignals: signals,
    alerts: groupAlerts(signals, state.alertReviews),
    dashboard: dashboardCounts(state, now),
    consumptionByMonth,
    topMembersByMonth,
    volumesByEstablishment: volumesByEstablishment(state),
    settlementDue: settlementDue(state),
    batches: batchRows(state),
  };
}
