'use client';

/**
 * The insurer portal's data, held in a client context.
 *
 * Two sources, one shape. On the mock, the world is seeded once and cut down
 * to the signed-in staff member's insurer with `scopeState`. Against the
 * backend (`NEXT_PUBLIC_API_URL`), the same `InsurerState` is read from the
 * server, already scoped to the token's insurer, and reloaded after every
 * write and every 30 seconds. Either way, what screens read is
 * `buildStoreView`: claim views, rows and aggregates, never a `ClaimRecord`,
 * so no screen can render a patient's phone or address.
 *
 * Writes are asynchronous in both modes. On the mock they are the pure
 * functions of lib/domain/, called with the session's role; against the
 * server, the server re-checks the role and the scope.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import type { PublicOrderId } from '@doctoli/domain/dto';
import type { Gnf } from '@doctoli/domain/money';
import type { PartnerEstablishment } from '@doctoli/domain/network';
import type { QuoteLineId } from '@doctoli/domain/quote';

import * as server from '@/lib/backend/actions';
import { USE_BACKEND } from '@/lib/backend/client';
import { loadInsurerState, type ServerAlert } from '@/lib/backend/state';
import { reviewAlert as reviewAlertPure } from '@/lib/domain/alerts';
import { setNetworkMembership as setNetworkPure } from '@/lib/domain/dashboard';
import {
  decideAuthorisation as decideAuthorisationPure,
  decideClaim as decideClaimPure,
  generateReimbursementBatch as generateBatchPure,
  verifyEnrolment as verifyEnrolmentPure,
  type ClaimDecision,
} from '@/lib/domain/mock-api';
import { scopeState } from '@/lib/domain/scope';
import { seedWorld } from '@/lib/domain/seed';
import { REJECTION_CODES, type InsurerClaim, type InsurerState, type MemberRecord, type Refusal } from '@/lib/domain/types';
import { REJECTION_CHOICES } from '@/lib/domain/rejection-choices';
import { useStaff } from '@/lib/session';
import { buildStoreView, type StoreView } from '@/lib/store-view';

type Outcome<T> = Promise<({ ok: true } & T) | Refusal>;

type StoreActions = {
  /** A pharmacy invoice (`DOC-…`) or an establishment's used voucher (`bon-…`). */
  decideClaim: (id: string, decision: ClaimDecision) => Outcome<object>;
  /** A pharmacy or an establishment. */
  generateReimbursementBatch: (payeeId: string) => Outcome<{ batch: { reference: string; total: Gnf } }>;
  verifyEnrolment: (
    memberId: string,
    decision: { approved: boolean; reason?: string },
  ) => Outcome<{ member: MemberRecord }>;
  setNetworkMembership: (
    establishmentId: string,
    inNetwork: boolean,
  ) => Outcome<{ establishment: PartnerEstablishment }>;
  decideAuthorisation: (
    id: PublicOrderId,
    lineId: QuoteLineId,
    decision: { approved: boolean; reason?: string; authorisationNumber?: string },
  ) => Outcome<{ claim: InsurerClaim }>;
  /** "Marquer comme examinée" on one fraud signal. */
  reviewAlert: (signalId: string) => Outcome<object>;
};

export type StoreValue = StoreView &
  StoreActions & {
    /** Against the backend: false until the first load lands. Always true on the mock. */
    ready: boolean;
    /** The last load error against the backend, in French. */
    loadError?: string;
    /** The reasons a claim may be rejected for: the server's list, or the mock's. */
    rejectionCodes: { code: string; label: string }[];
  };

const StoreContext = createContext<StoreValue | null>(null);

const EMPTY_STATE: InsurerState = {
  members: [],
  companies: [],
  claims: [],
  vouchers: [],
  network: [],
  batches: [],
  alertReviews: [],
};

const RELOAD_MS = 30_000;

/** The mock's reasons, in the order the reject dialog offers them. */
const MOCK_REJECTION_CODES = REJECTION_CHOICES.map((code) => ({ code, label: REJECTION_CODES[code] }));

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { account, insurer } = useStaff();
  const [state, setState] = useState<InsurerState>(() =>
    USE_BACKEND ? EMPTY_STATE : scopeState(seedWorld(), insurer.id),
  );
  const [ready, setReady] = useState(!USE_BACKEND);
  const [loadError, setLoadError] = useState<string>();
  // The latest state, so a write sees what is on screen.
  const current = useRef(state);
  const alerts = useRef<ServerAlert[]>([]);
  const [rejectionCodes, setRejectionCodes] = useState<{ code: string; label: string }[]>(MOCK_REJECTION_CODES);

  const reload = useCallback(async () => {
    try {
      const loaded = await loadInsurerState(insurer.id);
      current.current = loaded.state;
      alerts.current = loaded.alerts;
      if (loaded.rejectionCodes.length > 0) setRejectionCodes(loaded.rejectionCodes);
      setState(loaded.state);
      setLoadError(undefined);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Chargement impossible.');
    } finally {
      setReady(true);
    }
  }, [insurer.id]);

  useEffect(() => {
    if (!USE_BACKEND) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- an external load: state is set once the server answers
    void reload();
    const timer = setInterval(() => void reload(), RELOAD_MS);
    return () => clearInterval(timer);
  }, [reload]);

  const commit = useCallback(<T extends object>(result: ({ ok: true } & T & { state: InsurerState }) | Refusal) => {
    if (!result.ok) return result;
    current.current = result.state;
    setState(result.state);
    const rest: Record<string, unknown> = { ...result };
    delete rest.state;
    return rest as { ok: true } & T;
  }, []);

  /** Runs a server write, reloads, and finds what the screen wants to show from the fresh state. */
  const afterServer = useCallback(
    async <T extends object, R extends object>(
      write: Promise<({ ok: true } & T) | Refusal>,
      pick: (s: InsurerState) => R | undefined,
    ): Promise<({ ok: true } & T & R) | Refusal> => {
      const result = await write;
      if (!result.ok) return result;
      await reload();
      const picked = pick(current.current);
      if (!picked) return { ok: false, reason: 'Action enregistrée, mais l’élément est introuvable après rechargement.' };
      return { ...result, ...picked };
    },
    [reload],
  );

  const ctx = useMemo(() => ({ actorName: account.name }), [account.name]);

  const decideClaim = useCallback<StoreActions['decideClaim']>(
    async (id, decision) =>
      USE_BACKEND
        ? afterServer(server.decideClaim(id, decision), () => ({}))
        : commit(decideClaimPure(current.current, id, decision, account.role, { ...ctx, now: new Date() })),
    [account.role, afterServer, commit, ctx],
  );
  const generateReimbursementBatch = useCallback<StoreActions['generateReimbursementBatch']>(
    async (payeeId) =>
      USE_BACKEND
        ? afterServer(server.generateReimbursementBatch(current.current, payeeId), () => ({}))
        : commit(generateBatchPure(current.current, payeeId, account.role, { ...ctx, now: new Date() })),
    [account.role, afterServer, commit, ctx],
  );
  const verifyEnrolment = useCallback<StoreActions['verifyEnrolment']>(
    async (memberId, decision) =>
      USE_BACKEND
        ? afterServer(server.verifyEnrolment(memberId, decision), (s) => {
            const member = s.members.find((m) => m.id === memberId);
            return member ? { member } : undefined;
          })
        : commit(verifyEnrolmentPure(current.current, memberId, decision, account.role, { ...ctx, now: new Date() })),
    [account.role, afterServer, commit, ctx],
  );
  const setNetworkMembership = useCallback<StoreActions['setNetworkMembership']>(
    async (establishmentId, inNetwork) =>
      USE_BACKEND
        ? afterServer(server.setNetworkMembership(establishmentId, inNetwork), (s) => {
            const establishment = s.network.find((e) => e.id === establishmentId);
            return establishment ? { establishment } : undefined;
          })
        : commit(setNetworkPure(current.current, establishmentId, inNetwork, account.role, { insurerId: insurer.id })),
    [account.role, afterServer, commit, insurer.id],
  );
  const decideAuthorisation = useCallback<StoreActions['decideAuthorisation']>(
    async (id, lineId, decision) =>
      USE_BACKEND
        ? afterServer(server.decideAuthorisation(id, lineId, decision), (s) => {
            const claim = buildStoreView(s).claims.find((c) => c.id === id);
            return claim ? { claim } : undefined;
          })
        : commit(
            decideAuthorisationPure(current.current, id, lineId, decision, account.role, {
              ...ctx,
              now: new Date(),
            }),
          ),
    [account.role, afterServer, commit, ctx],
  );
  const reviewAlert = useCallback<StoreActions['reviewAlert']>(
    async (signalId) =>
      USE_BACKEND
        ? afterServer(server.reviewAlert(alerts.current, signalId), () => ({}))
        : commit(reviewAlertPure(current.current, signalId, account.role, { ...ctx, now: new Date() })),
    [account.role, afterServer, commit, ctx],
  );

  const view = useMemo(() => buildStoreView(state), [state]);
  const value = useMemo<StoreValue>(
    () => ({
      ...view,
      ready,
      loadError,
      rejectionCodes,
      decideClaim,
      generateReimbursementBatch,
      verifyEnrolment,
      setNetworkMembership,
      decideAuthorisation,
      reviewAlert,
    }),
    [view, ready, loadError, rejectionCodes, decideClaim, generateReimbursementBatch, verifyEnrolment, setNetworkMembership, decideAuthorisation, reviewAlert],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useStore must be used inside a StoreProvider');
  return value;
}
