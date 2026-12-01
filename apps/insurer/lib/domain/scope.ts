/**
 * One insurer per account.
 *
 * The server holds every insurer's data; a signed-in staff member works for
 * exactly one. `scopeState` cuts the world down to that insurer once, in the
 * mock layer, before the store hands anything to a screen — so a page added
 * later cannot forget the filter, and every write in mock-api.ts runs over a
 * state in which another insurer's records simply do not exist.
 */

import type { InsurerState } from '@/lib/domain/types';

/** Items that name their insurer directly. */
export function ofInsurer<T extends { insurerId: string }>(items: readonly T[], insurerId: string): T[] {
  return items.filter((item) => item.insurerId === insurerId);
}

export function scopeState(world: InsurerState, insurerId: string): InsurerState {
  const members = ofInsurer(world.members, insurerId);
  const memberIds = new Set(members.map((m) => m.id));
  const claims = ofInsurer(world.claims, insurerId);
  const claimIds = new Set<string>(claims.map((c) => c.id));
  return {
    members,
    companies: ofInsurer(world.companies, insurerId),
    claims,
    // A voucher names its member, not its insurer.
    vouchers: world.vouchers.filter((v) => memberIds.has(v.memberId)),
    network: world.network.filter((e) => e.insurerIds.includes(insurerId)),
    batches: ofInsurer(world.batches, insurerId),
    // A review names claims, not an insurer: kept only when all of them are ours.
    alertReviews: world.alertReviews.filter((r) => r.claimIds.every((id) => claimIds.has(id))),
  };
}
