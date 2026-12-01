'use client';

/**
 * Who is signed in.
 *
 * The account is a member of an insurer's staff, authenticated by phone and a
 * one-time code — the same credential every other DÔCTÔLI app uses. The
 * insurer is not a choice: it comes attached to the account, and it is what
 * every list in the portal is scoped to (see lib/domain/scope.ts).
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { recordSignIn, useIdleSignOut } from '@doctoli/console-session';
import { DEMO_OTP_CODE } from '@doctoli/domain/session-policy';
import { formatPhone, isValidGuineanMobile, normalisePhone } from '@doctoli/domain/session';
// Screens import these from '@/lib/session'; keep that path working.
export { formatPhone, isValidGuineanMobile, normalisePhone };

import {
  findStaffById,
  findStaffByPhone,
  insurerById,
  type Insurer,
  type StaffAccount,
} from '@/lib/directory';
import { backend, USE_BACKEND } from '@/lib/backend/client';
import { InsurerRole } from '@/lib/domain/permissions';
import type { ServerSession } from '@doctoli/api-client';

const STORAGE_KEY = 'doctoli.insurer.session';

/** The server's session as the portal's: account, role and the insurer it is scoped to. */
async function toInsurerSession(server: ServerSession): Promise<InsurerSession | null> {
  if (!server.insurerId) return null;
  const insurers = await backend.http
    .get<{ id: string; name: string }[]>('/insurers', { auth: false })
    .catch(() => [] as { id: string; name: string }[]);
  const role = server.role === InsurerRole.ADMIN ? InsurerRole.ADMIN : InsurerRole.AGENT;
  return {
    token: (await backend.http.tokens.load())?.accessToken ?? '',
    account: {
      id: server.accountId,
      phone: server.phone,
      name: server.fullName ?? '',
      role,
      insurerId: server.insurerId,
    },
    insurer: { id: server.insurerId, name: insurers.find((i) => i.id === server.insurerId)?.name ?? server.insurerId },
  };
}

export type InsurerSession = {
  token: string;
  account: StaffAccount;
  /** Resolved from the account, never chosen in the UI. */
  insurer: Insurer;
};

/** `loading` shows the splash; `signed-out` the sign-in screen. */
type Status = 'loading' | 'signed-out' | 'signed-in';

/** Why the last sign-out happened; the sign-in screen explains an idle one. */
export type SignOutReason = 'idle' | 'manual' | null;

type SessionValue = {
  status: Status;
  signOutReason: SignOutReason;
  session: InsurerSession | null;
  signIn: (session: InsurerSession) => void;
  signOut: () => void;
};

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [session, setSession] = useState<InsurerSession | null>(null);
  const [signOutReason, setSignOutReason] = useState<SignOutReason>(null);

  // Read after mount, never during render: the server has no localStorage.
  useEffect(() => {
    if (USE_BACKEND) {
      // The refresh token in sessionStorage is the session; the server says who it is.
      let cancelled = false;
      void backend.restore().then(async (server) => {
        const restored = server ? await toInsurerSession(server) : null;
        if (cancelled) return;
        setSession(restored);
        setStatus(restored ? 'signed-in' : 'signed-out');
      });
      return () => {
        cancelled = true;
      };
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        // Only the account id is persisted; role and insurer are re-resolved
        // from the directory, so a changed role takes effect on next launch.
        const { accountId } = JSON.parse(raw) as { accountId?: string };
        const account = accountId ? findStaffById(accountId) : undefined;
        const insurer = account ? insurerById(account.insurerId) : undefined;
        if (account && insurer) {
          // eslint-disable-next-line react-hooks/set-state-in-effect -- restore from storage after hydration
          setSession({ token: `tok-${account.id}`, account, insurer });
          setStatus('signed-in');
          return;
        }
      }
    } catch {
      // Storage disabled: the session lasts as long as the tab.
    }
    setStatus('signed-out');
  }, []);

  const signIn = useCallback((next: InsurerSession) => {
    // A fresh sign-in is activity: the idle clock starts now, not from a stale stored time.
    recordSignIn('insurer');
    setSession(next);
    setSignOutReason(null);
    setStatus('signed-in');
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ accountId: next.account.id }));
    } catch {
      /* see above */
    }
  }, []);

  const endSession = useCallback((reason: Exclude<SignOutReason, null>) => {
    setSession(null);
    setSignOutReason(reason);
    setStatus('signed-out');
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* see above */
    }
  }, []);

  const signOut = useCallback(() => {
    if (USE_BACKEND) void backend.signOut();
    endSession('manual');
  }, [endSession]);
  const signOutIdle = useCallback(() => {
    if (USE_BACKEND) void backend.signOut();
    endSession('idle');
  }, [endSession]);
  // The server ended the session (idle timeout, revoked refresh token).
  useEffect(() => (USE_BACKEND ? backend.onSessionLost(() => endSession('idle')) : undefined), [endSession]);
  useIdleSignOut('insurer', signOutIdle, { enabled: status === 'signed-in' });

  const value = useMemo(
    () => ({ status, session, signOutReason, signIn, signOut }),
    [status, session, signOutReason, signIn, signOut],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside a SessionProvider');
  return value;
}

/** The signed-in staff member and their insurer, below the auth gate. */
export function useStaff(): { account: StaffAccount; insurer: Insurer } {
  const { session } = useSession();
  if (!session) throw new Error('useStaff used outside an authenticated tree');
  return { account: session.account, insurer: session.insurer };
}

/* --------------------------------------------------------------- mock auth */


export async function requestOtp(phone: string): Promise<{ challengeId: string }> {
  if (USE_BACKEND) {
    await backend.requestOtp(normalisePhone(phone));
    return { challengeId: normalisePhone(phone) };
  }
  await new Promise((resolve) => setTimeout(resolve, 400));
  return { challengeId: `ch-${normalisePhone(phone)}-${Date.now()}` };
}

export type SignInResult =
  | { ok: true; session: InsurerSession }
  | { ok: false; reason: 'invalid_code' | 'unknown_account'; message?: string };

export async function verifyOtp(phone: string, code: string): Promise<SignInResult> {
  if (USE_BACKEND) {
    const result = await backend.verifyOtp(normalisePhone(phone), code);
    if (!result.ok) {
      return {
        ok: false,
        reason: result.reason === 'unknown_account' ? 'unknown_account' : 'invalid_code',
        message: result.message,
      };
    }
    const session = await toInsurerSession(result.session);
    return session ? { ok: true, session } : { ok: false, reason: 'unknown_account' };
  }
  await new Promise((resolve) => setTimeout(resolve, 400));
  if (code !== DEMO_OTP_CODE) return { ok: false, reason: 'invalid_code' };

  const account = findStaffByPhone(normalisePhone(phone));
  const insurer = account ? insurerById(account.insurerId) : undefined;
  if (!account || !insurer) return { ok: false, reason: 'unknown_account' };

  return { ok: true, session: { token: `tok-${account.id}-${Date.now()}`, account, insurer } };
}
