/**
 * The insurer's writes against the backend (FRONTEND-API §4.6). Each one asks
 * the server, which re-checks the role and the insurer scope; the portal then
 * reloads its state. Refusals carry the server's French message.
 */

import { isApiError, IntentKeys } from '@doctoli/api-client';
import type { Gnf } from '@doctoli/domain/money';

import type { ClaimDecision } from '@/lib/domain/mock-api';
import type { InsurerState, Refusal } from '@/lib/domain/types';

import { backend } from './client';
import type { ServerAlert } from './state';

const intents = new IntentKeys();

export async function attempt<T>(fn: () => Promise<T>): Promise<({ ok: true } & T) | Refusal> {
  try {
    return { ok: true, ...(await fn()) };
  } catch (error) {
    if (isApiError(error)) return { ok: false, reason: error.message };
    throw error;
  }
}

/** The server's claim id: `FAC-<orderId>` or `FAC-<voucherId>`. */
const claimId = (id: string) => (id.startsWith('FAC-') ? id : `FAC-${id}`);

export function decideClaim(id: string, decision: ClaimDecision) {
  const body = { approved: decision.approved, amount: decision.amount, rejectionCode: decision.rejectionCode };
  return attempt(async () => {
    await intents.run(`claim:${id}:${JSON.stringify(body)}`, (key) =>
      backend.http.post(`/insurer/claims/${encodeURIComponent(claimId(id))}/decision`, body, { idempotencyKey: key }),
    );
    return {};
  });
}

export function generateReimbursementBatch(state: InsurerState, payeeId: string) {
  const isPharmacy = state.network.some((e) => e.id === payeeId && e.kind === 'pharmacie') || payeeId.startsWith('pha-');
  const body = isPharmacy ? { pharmacyId: payeeId } : { establishmentId: payeeId };
  return attempt(async () => {
    const raw = await intents.run(`batch:${payeeId}`, (key) =>
      backend.http.post<{ reference?: string; id?: string; total?: number; amount?: number }>(
        '/insurer/batches',
        body,
        { idempotencyKey: key },
      ),
    );
    return {
      batch: { reference: raw?.reference ?? raw?.id ?? '', total: Math.round(raw?.total ?? raw?.amount ?? 0) as Gnf },
    };
  });
}

export function verifyEnrolment(memberId: string, decision: { approved: boolean; reason?: string }) {
  return attempt(async () => {
    await backend.http.post(`/insurer/enrolments/${encodeURIComponent(memberId)}/decision`, decision);
    return {};
  });
}

export function setNetworkMembership(establishmentId: string, inNetwork: boolean) {
  return attempt(async () => {
    await backend.http.put(`/insurer/network/${encodeURIComponent(establishmentId)}`, { inNetwork });
    return {};
  });
}

export function decideAuthorisation(
  orderId: string,
  lineId: string,
  decision: { approved: boolean; reason?: string; authorisationNumber?: string },
) {
  return attempt(async () => {
    await backend.http.post(
      `/insurer/authorisations/${encodeURIComponent(orderId)}/${encodeURIComponent(lineId)}`,
      decision,
    );
    return {};
  });
}

export function reviewAlert(alerts: ServerAlert[], signalId: string) {
  const alert = alerts.find((a) => a.signalId === signalId);
  if (!alert) {
    return Promise.resolve<Refusal>({ ok: false, reason: 'Alerte introuvable sur le serveur. Rechargez la page.' });
  }
  return attempt(async () => {
    await backend.http.post(`/insurer/alerts/${encodeURIComponent(alert.serverId)}/review`);
    return {};
  });
}
