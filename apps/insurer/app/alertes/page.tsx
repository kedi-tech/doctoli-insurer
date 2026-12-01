'use client';

import Link from 'next/link';
import { AlertTriangle, CheckCheck, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@doctoli/console-ui/badge';
import { Button } from '@doctoli/console-ui/button';
import { formatDateTime } from '@/lib/format';
import { useStore } from '@/lib/store';

function ClaimLinks({ ids }: { ids: string[] }) {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label="Réclamations concernées">
      {ids.map((id) => (
        <li key={id}>
          <Link href={`/reclamations/${encodeURIComponent(id)}`} className="text-primary tabular underline-offset-4 hover:underline">
            {id}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function AlertsPage() {
  const { alerts, members, reviewAlert } = useStore();
  const memberName = (id: string) => members.find((m) => m.id === id)?.beneficiaries[0]?.fullName ?? id;

  return (
    <div className="p-container-margin gap-stack-lg mx-auto flex w-full max-w-[1440px] flex-col">
      <header>
        <h1 className="text-display-lg text-on-surface">Alertes</h1>
        <p className="text-body-md text-muted-foreground">
          Signaux de fraude à examiner. Un signal n’est jamais un rejet automatique : la décision se prend sur la
          réclamation.
        </p>
      </header>

      <section aria-labelledby="open-title" className="flex flex-col gap-3">
        <h2 id="open-title" className="text-title-md text-on-surface">
          À examiner{' '}
          <span className="tabular text-muted-foreground font-normal">
            ({alerts.open.reduce((n, g) => n + g.count, 0)})
          </span>
        </h2>
        {alerts.open.length === 0 ? (
          <p className="text-body-md text-muted-foreground">Aucune alerte à examiner.</p>
        ) : (
          alerts.open.map((group) => (
            <article key={group.kind} className="surface-card flex flex-col gap-3 p-5" aria-label={group.label}>
              <header className="flex flex-wrap items-center gap-2">
                <AlertTriangle className="text-on-warning-container size-5 shrink-0" aria-hidden />
                <h3 className="text-title-md text-on-surface">{group.label}</h3>
                <Badge variant="warning" className="tabular">
                  {group.count} signal{group.count > 1 ? 's' : ''}
                </Badge>
              </header>
              <ul className="flex flex-col gap-2">
                {group.signals.map((s) => (
                  <li key={s.id} className="border-border flex flex-wrap items-center gap-3 rounded-lg border p-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <ClaimLinks ids={s.claimIds} />
                      <p className="text-label-md text-muted-foreground">
                        Assuré :{' '}
                        <Link href={`/assures/${s.memberId}`} className="underline-offset-4 hover:underline">
                          {memberName(s.memberId)}
                        </Link>
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const r = await reviewAlert(s.id);
                        if (r.ok) toast.success(`${group.label} : alerte marquée comme examinée.`);
                        else toast.error(r.reason);
                      }}
                    >
                      <CheckCheck aria-hidden /> Marquer comme examinée
                    </Button>
                  </li>
                ))}
              </ul>
            </article>
          ))
        )}
      </section>

      <section aria-labelledby="reviewed-title" className="surface-card flex flex-col gap-3 p-5">
        <h2 id="reviewed-title" className="text-title-md text-on-surface">
          Examinées <span className="tabular text-muted-foreground font-normal">({alerts.reviewed.length})</span>
        </h2>
        {alerts.reviewed.length === 0 ? (
          <p className="text-body-md text-muted-foreground">Aucune alerte examinée.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {alerts.reviewed.map((r) => (
              <li key={r.id} className="border-border flex flex-wrap items-center gap-3 rounded-lg border p-3">
                <CheckCircle2 className="text-muted-foreground size-4 shrink-0" aria-hidden />
                <span className="text-body-md text-on-surface font-semibold">{r.label}</span>
                <ClaimLinks ids={r.claimIds} />
                <span className="text-label-md text-muted-foreground ml-auto">
                  Examinée par {r.reviewedBy} le <span className="tabular">{formatDateTime(r.reviewedAt)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
