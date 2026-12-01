'use client';

import { useState } from 'react';
import { FileStack, Lock } from 'lucide-react';
import { toast } from 'sonner';

import { formatGnf } from '@doctoli/domain/money';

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
import { SOURCE_LABEL } from '@/lib/domain/claims';
import { canSettle } from '@/lib/domain/permissions';
import { formatDate } from '@/lib/format';
import { useStaff } from '@/lib/session';
import { useStore } from '@/lib/store';

const READ_ONLY = 'Lecture seule — réservé à l’administrateur assureur.';

export default function BatchesPage() {
  const { account } = useStaff();
  const { settlementDue, batches, generateReimbursementBatch } = useStore();
  const canGenerate = canSettle(account.role).allowed;
  const [confirming, setConfirming] = useState<string | null>(null);
  const target = settlementDue.find((d) => d.payeeId === confirming);

  return (
    <div className="p-container-margin gap-stack-lg mx-auto flex w-full max-w-[1440px] flex-col">
      <header>
        <h1 className="text-display-lg text-on-surface">Bordereaux</h1>
        <p className="text-body-md text-muted-foreground">
          Règlement groupé, par pharmacie et par établissement, des réclamations validées (factures et bons de prise en
          charge). Simulé : aucun virement n’est émis.
        </p>
      </header>
      {!canGenerate && (
        <p className="bg-surface-container text-on-surface text-body-sm flex items-center gap-2 rounded-lg p-3">
          <Lock className="size-4 shrink-0" aria-hidden />
          {READ_ONLY}
        </p>
      )}

      <section className="surface-card flex flex-col gap-4 p-5" aria-labelledby="due-title">
        <h2 id="due-title" className="text-title-md text-on-surface">
          À régler
        </h2>
        {settlementDue.length === 0 ? (
          <p className="text-body-md text-muted-foreground">Aucune réclamation validée à régler.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Bénéficiaire du paiement</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Réclamations</TableHead>
                <TableHead className="text-right">Total validé</TableHead>
                <TableHead>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {settlementDue.map((d) => (
                <TableRow key={d.payeeId}>
                  <TableCell>{d.payeeName}</TableCell>
                  <TableCell>{SOURCE_LABEL[d.payeeKind]}</TableCell>
                  <TableCell className="tabular text-right">{d.claimCount}</TableCell>
                  <TableCell className="tabular text-right">{formatGnf(d.total)}</TableCell>
                  <TableCell>
                    {canGenerate ? (
                      <Button size="sm" onClick={() => setConfirming(d.payeeId)}>
                        <FileStack aria-hidden /> Générer le bordereau
                      </Button>
                    ) : (
                      <span className="text-label-md text-muted-foreground">{READ_ONLY}</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="surface-card flex flex-col gap-4 p-5" aria-labelledby="history-title">
        <h2 id="history-title" className="text-title-md text-on-surface">
          Historique
        </h2>
        {batches.length === 0 ? (
          <p className="text-body-md text-muted-foreground">Aucun bordereau.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Référence</TableHead>
                <TableHead>Bénéficiaire du paiement</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Réclamations</TableHead>
                <TableHead>Payé le</TableHead>
                <TableHead>Généré par</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {batches.map((b) => (
                <TableRow key={b.reference}>
                  <TableCell className="tabular">{b.reference}</TableCell>
                  <TableCell>
                    {b.payeeName}
                    <p className="text-label-md text-muted-foreground">{SOURCE_LABEL[b.payeeKind]}</p>
                  </TableCell>
                  <TableCell className="tabular text-right">{formatGnf(b.total)}</TableCell>
                  <TableCell className="tabular text-right">{b.claimCount}</TableCell>
                  <TableCell className="tabular">{formatDate(b.paidAt)}</TableCell>
                  <TableCell>{b.generatedBy}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <Dialog open={!!target} onOpenChange={(o) => !o && setConfirming(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Générer le bordereau de {target?.payeeName} ?</DialogTitle>
            <DialogDescription>
              {target && (
                <>
                  <span className="tabular">{target.claimCount}</span> réclamation{target.claimCount > 1 ? 's' : ''} pour un
                  total de <span className="tabular">{formatGnf(target.total)}</span>. Elles passeront à « Payée ».
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(null)}>
              Annuler
            </Button>
            <Button
              onClick={async () => {
                if (target) {
                  const r = await generateReimbursementBatch(target.payeeId);
                  if (r.ok) toast.success(`Bordereau ${r.batch.reference} : ${formatGnf(r.batch.total)}.`);
                  else toast.error(r.reason);
                }
                setConfirming(null);
              }}
            >
              Générer le bordereau
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
