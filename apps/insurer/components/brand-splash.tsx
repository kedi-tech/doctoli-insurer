import { ShieldCheck } from 'lucide-react';

/**
 * Shown while the stored session is read back, so a reload never flashes the
 * sign-in screen at somebody who is already signed in.
 */
export function BrandSplash({ subtitle = 'Portail assureur' }: { subtitle?: string }) {
  return (
    <div className="bg-primary fixed inset-0 z-50 flex flex-col items-center justify-center gap-4">
      <div className="flex size-16 items-center justify-center rounded-xl bg-white/15">
        <ShieldCheck className="size-8 text-white" />
      </div>
      <span className="text-display-lg tracking-[2px] text-white">DÔCTÔLI</span>
      <div className="h-0.5 w-12 rounded-full bg-white/70" />
      <p className="text-label-md text-white/90 uppercase">{subtitle}</p>
    </div>
  );
}
