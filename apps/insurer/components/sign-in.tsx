'use client';

import { ShieldCheck } from 'lucide-react';

import { OtpSignIn, SessionGate } from '@doctoli/console-ui/otp-sign-in';
import { idleSignOutNotice } from '@doctoli/console-session';
import { BrandSplash } from '@/components/brand-splash';
import { USE_BACKEND } from '@/lib/backend/client';
import { requestOtp, useSession, verifyOtp } from '@/lib/session';

/** An insurer's staff member signs in and lands on their own insurer's portfolio. */
export function SignIn() {
  const { signIn, signOutReason } = useSession();
  return (
    <OtpSignIn
      icon={<ShieldCheck className="size-7" />}
      cardShadowClassName="shadow-[0_4px_24px_-8px_rgb(0_65_200_/_0.12)]"
      title="Connexion assureur"
      intro="Entrez votre numéro personnel. Vous arriverez directement sur le portefeuille de votre assureur."
      openLabel="Ouvrir mon tableau de bord"
      unknownAccountMessage="Aucun compte assureur n’est enregistré avec ce numéro. Contactez l’administrateur de votre assureur."
      notice={signOutReason === 'idle' ? idleSignOutNotice('insurer') : null}
      demoNumbers={
        USE_BACKEND
          ? undefined
          : 'Numéros enregistrés : 622 33 11 00 (Ansoumane Djiguinee, agent de sinistres), 655 44 22 11 (Jean Claude Kolie, administrateur assureur).'
      }
      requestOtp={requestOtp}
      verifyOtp={verifyOtp}
      onSignedIn={signIn}
    />
  );
}

/** Splash, sign-in or console; the console never renders without a staff member (`useStaff()`). */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const { status } = useSession();
  return (
    <SessionGate status={status} splash={<BrandSplash />} signIn={<SignIn />}>
      {children}
    </SessionGate>
  );
}
