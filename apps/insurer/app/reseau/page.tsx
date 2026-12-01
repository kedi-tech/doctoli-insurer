'use client';

import { useState } from 'react';
import { Lock } from 'lucide-react';
import { toast } from 'sonner';

import { formatGnf, gnf } from '@doctoli/domain/money';

import { Button } from '@doctoli/console-ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@doctoli/console-ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@doctoli/console-ui/table';
import { isInNetwork } from '@/lib/domain/dashboard';
import { canManageNetwork } from '@/lib/domain/permissions';
import { KIND_LABEL } from '@/lib/format';
import { useStaff } from '@/lib/session';
import { useStore } from '@/lib/store';

const READ_ONLY = 'Lecture seule — réservé à l’administrateur assureur.';

export default function NetworkPage() {
  const { account, insurer } = useStaff();
  const { network, volumesByEstablishment: volumes, setNetworkMembership } = useStore();
  const canManage = canManageNetwork(account.role).allowed;
  const [removing, setRemoving] = useState<string | null>(null);

  const target = network.find((e) => e.id === removing);

  async function apply(id: string, inNetwork: boolean) {
    const r = await setNetworkMembership(id, inNetwork);
    if (!r.ok) toast.error(r.reason);
    else toast.success(inNetwork ? `${r.establishment.name} ajouté au réseau.` : `${r.establishment.name} retiré du réseau.`);
  }

  return (
    <div className="p-container-margin gap-stack-lg mx-auto flex w-full max-w-[1440px] flex-col">
      <header>
        <h1 className="text-display-lg text-on-surface">Réseau</h1>
        <p className="text-body-md text-muted-foreground">
          Hôpitaux, cliniques et pharmacies partenaires de votre assureur.
        </p>
      </header>
      {!canManage && (
        <p className="bg-surface-container text-on-surface text-body-sm flex items-center gap-2 rounded-lg p-3">
          <Lock className="size-4 shrink-0" aria-hidden />
          {READ_ONLY}
        </p>
      )}

      <div className="surface-card p-5">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Établissement</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Commune</TableHead>
              <TableHead className="text-right">Réclamations depuis le début</TableHead>
              <TableHead className="text-right">Part assureur depuis le début</TableHead>
              <TableHead>Dans le réseau</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {network.map((e) => {
              const inNet = isInNetwork(e, insurer.id);
              const v = volumes[e.id];
              const label = `${e.name} : ${inNet ? 'dans le réseau' : 'hors réseau'}`;
              return (
                <TableRow key={e.id}>
                  <TableCell>{e.name}</TableCell>
                  <TableCell>{KIND_LABEL[e.kind]}</TableCell>
                  <TableCell>{e.commune}</TableCell>
                  <TableCell className="tabular text-right">{v?.count ?? 0}</TableCell>
                  <TableCell className="tabular text-right">{formatGnf(gnf(v?.share ?? 0))}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={inNet}
                        aria-label={label}
                        disabled={!canManage}
                        onClick={() => (inNet ? setRemoving(e.id) : apply(e.id, true))}
                        className={
                          'focus-visible:ring-ring/50 relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-60 ' +
                          (inNet ? 'bg-primary' : 'bg-outline')
                        }
                      >
                        <span
                          className={
                            'absolute top-0.5 left-0.5 size-5 rounded-full bg-white transition-transform ' +
                            (inNet ? 'translate-x-5' : '')
                          }
                        />
                      </button>
                      <span className="text-body-sm text-on-surface">{inNet ? 'Dans le réseau' : 'Hors réseau'}</span>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        {!canManage && <p className="text-label-md text-muted-foreground mt-3">{READ_ONLY}</p>}
      </div>

      <Dialog open={!!target} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Retirer {target?.name} du réseau ?</DialogTitle>
            <DialogDescription>Vos assurés ne le verront plus.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)}>
              Annuler
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (target) apply(target.id, false);
                setRemoving(null);
              }}
            >
              Retirer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
