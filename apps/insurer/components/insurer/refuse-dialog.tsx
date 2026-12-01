'use client';

import { useState } from 'react';

import { Button } from '@doctoli/console-ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@doctoli/console-ui/dialog';
import { Label } from '@doctoli/console-ui/label';
import { Textarea } from '@doctoli/console-ui/textarea';

/** Refusing an enrolment needs a written reason; the mock API enforces it too. */
export function RefuseDialog({
  memberName,
  open,
  onOpenChange,
  onConfirm,
}: {
  memberName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Returns an error message to show, or null when it went through. */
  onConfirm: (reason: string) => string | null | Promise<string | null>;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setReason('');
          setError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Refuser l’adhésion de {memberName}</DialogTitle>
          <DialogDescription>Le motif est obligatoire et sera communiqué à l’assuré.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="refusal-reason">Motif du refus</Label>
          <Textarea
            id="refusal-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-invalid={error ? true : undefined}
            required
          />
          {error && (
            <p role="alert" className="text-destructive text-body-sm">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button
            variant="destructive"
            onClick={async () => {
              if (!reason.trim()) return setError('Un motif de refus est obligatoire.');
              const err = await onConfirm(reason.trim());
              if (err) setError(err);
              else onOpenChange(false);
            }}
          >
            Refuser
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
