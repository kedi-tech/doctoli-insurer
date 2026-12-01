'use client';

import { useMemo, useState } from 'react';
import { Building2, Pill } from 'lucide-react';

import type { ClaimStatus } from '@doctoli/domain/dto';

import { CLAIM_STATUS_ICON } from '@/components/insurer/claim-status-badge';
import { ClaimTable } from '@/components/insurer/claim-table';
import { Button } from '@doctoli/console-ui/button';
import { filterClaimRows, SOURCE_LABEL, type ClaimSource } from '@/lib/domain/claims';
import { CLAIM_STATUS_LABEL } from '@/lib/format';
import { useStore } from '@/lib/store';

const STATUSES: ClaimStatus[] = ['a_soumettre', 'soumise', 'validee', 'rejetee', 'payee'];
const SOURCES: { key: ClaimSource; Icon: typeof Pill }[] = [
  { key: 'pharmacie', Icon: Pill },
  { key: 'etablissement', Icon: Building2 },
];

export default function ClaimsPage() {
  const { claimRows } = useStore();
  const [status, setStatus] = useState<ClaimStatus | 'toutes'>('toutes');
  const [source, setSource] = useState<ClaimSource | 'toutes'>('toutes');
  const rows = useMemo(() => filterClaimRows(claimRows, { status, source }), [claimRows, status, source]);

  return (
    <div className="p-container-margin gap-stack-lg mx-auto flex w-full max-w-[1440px] flex-col">
      <header>
        <h1 className="text-display-lg text-on-surface">Réclamations</h1>
        <p className="text-body-md text-muted-foreground">
          Factures des pharmacies et bons de prise en charge utilisés par les établissements, à valider ou rejeter avant
          tout règlement. Une alerte de fraude se signale ici, elle ne rejette jamais une réclamation.
        </p>
      </header>

      <section className="surface-card flex flex-col gap-4 p-5" aria-label="Liste des réclamations">
        <div className="flex flex-col gap-3">
          <div role="group" aria-label="Filtrer par statut" className="flex flex-wrap gap-2">
            <Button size="sm" variant={status === 'toutes' ? 'default' : 'outline'} aria-pressed={status === 'toutes'} onClick={() => setStatus('toutes')}>
              Tous les statuts
            </Button>
            {STATUSES.map((s) => {
              const Icon = CLAIM_STATUS_ICON[s];
              return (
                <Button key={s} size="sm" variant={status === s ? 'default' : 'outline'} aria-pressed={status === s} onClick={() => setStatus(s)}>
                  <Icon aria-hidden />
                  {CLAIM_STATUS_LABEL[s]}
                </Button>
              );
            })}
          </div>
          <div role="group" aria-label="Filtrer par source" className="flex flex-wrap gap-2">
            <Button size="sm" variant={source === 'toutes' ? 'default' : 'outline'} aria-pressed={source === 'toutes'} onClick={() => setSource('toutes')}>
              Toutes les sources
            </Button>
            {SOURCES.map(({ key, Icon }) => (
              <Button key={key} size="sm" variant={source === key ? 'default' : 'outline'} aria-pressed={source === key} onClick={() => setSource(key)}>
                <Icon aria-hidden />
                {SOURCE_LABEL[key]}
              </Button>
            ))}
          </div>
        </div>
        <p className="text-label-md text-muted-foreground" aria-live="polite">
          <span className="tabular">{rows.length}</span> réclamation{rows.length > 1 ? 's' : ''}
        </p>
        {rows.length === 0 ? (
          <p className="text-body-md text-muted-foreground">Aucune réclamation ne correspond.</p>
        ) : (
          <ClaimTable rows={rows} />
        )}
      </section>
    </div>
  );
}
