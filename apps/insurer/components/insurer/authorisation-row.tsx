'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { toast } from 'sonner';

import { publicOrderId } from '@doctoli/domain/dto';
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
import { Input } from '@doctoli/console-ui/input';
import { Label } from '@doctoli/console-ui/label';
import { TableCell, TableRow } from '@doctoli/console-ui/table';
import { Textarea } from '@doctoli/console-ui/textarea';
import type { AuthorisationRow as Row } from '@/lib/domain/claims';
import { useStore } from '@/lib/store';

type Mode = 'approve' | 'refuse' | null;

const COPY = {
  approve: {
    title: 'Approuver l’accord préalable',
    field: "Numéro d'autorisation",
    missing: 'Un numéro d’accord est obligatoire pour autoriser.',
    confirm: 'Approuver',
  },
  refuse: {
    title: 'Refuser l’accord préalable',
    field: 'Motif',
    missing: 'Un motif est obligatoire pour refuser l’accord préalable.',
    confirm: 'Refuser',
  },
} as const;

/**
 * One quote line awaiting accord préalable, with its two decisions. Once
 * decided the row is no longer in the store's list, so it disappears; the
 * claim's amount is recomputed by the mock API (`decideAuthorisation`).
 */
export function AuthorisationRow({ row, allowed }: { row: Row; allowed: boolean }) {
  const { decideAuthorisation } = useStore();
  const [mode, setMode] = useState<Mode>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  function close() {
    setMode(null);
    setValue('');
    setError(null);
  }

  async function confirm() {
    if (!mode) return;
    const text = value.trim();
    if (!text) return setError(COPY[mode].missing);
    const r = await decideAuthorisation(
      publicOrderId(row.claimId),
      row.lineId,
      mode === 'approve' ? { approved: true, authorisationNumber: text } : { approved: false, reason: text },
    );
    if (!r.ok) return setError(r.reason);
    toast.success(
      mode === 'approve'
        ? `${row.label} : accord ${text} enregistré. Montant réclamé : ${formatGnf(r.claim.amountClaimed)}.`
        : `${row.label} : accord refusé. Montant réclamé : ${formatGnf(r.claim.amountClaimed)}.`,
    );
    close();
  }

  const copy = mode ? COPY[mode] : null;

  return (
    <TableRow>
      <TableCell>
        {row.label}
        <p className="text-label-md text-muted-foreground">
          <Link href={`/reclamations/${row.claimId}`} className="tabular underline-offset-4 hover:underline">
            {row.claimId}
          </Link>
        </p>
      </TableCell>
      <TableCell className="tabular text-right">{row.quantity}</TableCell>
      <TableCell className="tabular text-right">
        {formatGnf(row.lineTotal)}
        {row.quantity > 1 && <p className="text-label-md text-muted-foreground">{formatGnf(row.unitPrice)} l’unité</p>}
      </TableCell>
      <TableCell>
        <Link href={`/assures/${row.memberId}`} className="text-primary underline-offset-4 hover:underline">
          {row.memberName}
        </Link>
      </TableCell>
      <TableCell>{row.beneficiaryName}</TableCell>
      <TableCell>{row.pharmacyName}</TableCell>
      <TableCell>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!allowed} onClick={() => setMode('approve')}>
            <Check aria-hidden /> Approuver
          </Button>
          <Button size="sm" variant="outline" disabled={!allowed} onClick={() => setMode('refuse')}>
            <X aria-hidden /> Refuser
          </Button>
        </div>
        <Dialog open={!!mode} onOpenChange={(o) => !o && close()}>
          <DialogContent>
            {copy && (
              <>
                <DialogHeader>
                  <DialogTitle>{copy.title}</DialogTitle>
                  <DialogDescription>
                    {row.label} × {row.quantity} · {row.beneficiaryName} · {row.pharmacyName}
                  </DialogDescription>
                </DialogHeader>
                <div className="flex flex-col gap-2">
                  <Label htmlFor={`auth-${row.claimId}-${row.lineId}`}>{copy.field}</Label>
                  {mode === 'approve' ? (
                    <Input
                      id={`auth-${row.claimId}-${row.lineId}`}
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                      aria-invalid={error ? true : undefined}
                      required
                    />
                  ) : (
                    <Textarea
                      id={`auth-${row.claimId}-${row.lineId}`}
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                      aria-invalid={error ? true : undefined}
                      required
                    />
                  )}
                  {error && (
                    <p role="alert" className="text-destructive text-body-sm">
                      {error}
                    </p>
                  )}
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={close}>
                    Annuler
                  </Button>
                  <Button variant={mode === 'refuse' ? 'destructive' : 'default'} onClick={confirm}>
                    {copy.confirm}
                  </Button>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>
      </TableCell>
    </TableRow>
  );
}
