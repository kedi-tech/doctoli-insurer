import { AlertTriangle, CloudOff, MapPin, ShieldAlert } from 'lucide-react';

import { Badge } from '@doctoli/console-ui/badge';
import type { ProofView } from '@/lib/domain/claims';
import { formatDateTime } from '@/lib/format';

/** The proof of delivery or counter handover, or a plain statement that there is none. */
export function ProofOfDelivery({ proof }: { proof: ProofView | null }) {
  if (!proof) {
    return (
      <p className="text-body-md text-on-surface flex items-center gap-2">
        <ShieldAlert className="text-destructive size-4 shrink-0" aria-hidden />
        Aucune preuve de délivrance enregistrée.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
        <div>
          <dt className="text-label-md text-muted-foreground">Type</dt>
          <dd className="text-body-md text-on-surface">{proof.kindLabel}</dd>
        </div>
        <div>
          <dt className="text-label-md text-muted-foreground">Heure (UTC)</dt>
          <dd className="tabular text-body-md text-on-surface">{formatDateTime(proof.at)}</dd>
        </div>
        <div>
          <dt className="text-label-md text-muted-foreground">Position GPS</dt>
          <dd className="tabular text-body-md text-on-surface flex items-center gap-1">
            <MapPin className="size-4 shrink-0" aria-hidden />
            {proof.latitude.toFixed(4)}, {proof.longitude.toFixed(4)}
          </dd>
        </div>
        <div>
          <dt className="text-label-md text-muted-foreground">Coursier ou agent</dt>
          <dd className="text-body-md text-on-surface">{proof.courierId}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2">
        {proof.capturedOffline && (
          <Badge variant="secondary">
            <CloudOff aria-hidden />
            Capturé hors ligne
          </Badge>
        )}
      </div>
      {proof.varianceWarning && (
        <p role="note" className="bg-warning-container text-on-warning-container text-body-sm flex items-center gap-2 rounded-lg p-3">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          {proof.varianceWarning}
        </p>
      )}
    </div>
  );
}
