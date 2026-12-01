'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, Check, Info, X } from 'lucide-react';
import { toast } from 'sonner';

import { formatGnf, gnf, type Gnf } from '@doctoli/domain/money';

import { ClaimStatusBadge } from '@/components/insurer/claim-status-badge';
import { PrescriptionImage } from '@/components/insurer/prescription-image';
import { ProofOfDelivery } from '@/components/insurer/proof-of-delivery';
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@doctoli/console-ui/table';
import type {
  ActionGate,
  ClaimDetail as ClaimDetailData,
  EstablishmentClaimDetail,
  PharmacyClaimDetail,
  SignalView,
  VoucherView,
} from '@/lib/domain/claims';
import { CLAIM_STATUS_LABEL, formatDate, formatRate } from '@/lib/format';
import { useStore } from '@/lib/store';

export { REJECTION_CHOICES } from '@/lib/domain/rejection-choices';

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section className="surface-card flex flex-col gap-3 p-5" aria-labelledby={id}>
      <h2 id={id} className="text-title-md text-on-surface">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Amount({ label, value }: { label: string; value: Gnf }) {
  return (
    <div>
      <dt className="text-label-md text-muted-foreground">{label}</dt>
      <dd className="tabular text-headline-md text-on-surface">{formatGnf(value)}</dd>
    </div>
  );
}

function Signals({ signals }: { signals: SignalView[] }) {
  if (signals.length === 0) return <p className="text-body-md text-muted-foreground">Aucun signal de fraude.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {signals.map((s) => (
        <li key={s.id} className="bg-warning-container text-on-warning-container text-body-sm flex flex-wrap items-center gap-2 rounded-lg p-3">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          <span className="font-semibold">{s.label}</span>
          <span>· {s.claimIds.join(', ')}</span>
          <Link href="/alertes" className="ml-auto underline underline-offset-4">
            Voir les alertes
          </Link>
        </li>
      ))}
      <li className="text-label-md text-muted-foreground">
        Un signal est à examiner ; il ne bloque ni ne rejette la réclamation.
      </li>
    </ul>
  );
}

function VoucherSummary({ voucher }: { voucher: VoucherView }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-3">
      <div>
        <dt className="text-label-md text-muted-foreground">Bon</dt>
        <dd className="text-body-md text-on-surface">
          <Link href={`/reclamations/${encodeURIComponent(voucher.id)}`} className="text-primary underline-offset-4 hover:underline">
            {voucher.id}
          </Link>
        </dd>
      </div>
      <div>
        <dt className="text-label-md text-muted-foreground">Acte</dt>
        <dd className="text-body-md text-on-surface">{voucher.act}</dd>
      </div>
      <div>
        <dt className="text-label-md text-muted-foreground">Établissement</dt>
        <dd className="text-body-md text-on-surface">{voucher.establishmentName}</dd>
      </div>
      <div>
        <dt className="text-label-md text-muted-foreground">Émis le</dt>
        <dd className="tabular text-body-md text-on-surface">{formatDate(voucher.issuedAt)}</dd>
      </div>
      <div>
        <dt className="text-label-md text-muted-foreground">Tarif</dt>
        <dd className="tabular text-body-md text-on-surface">{formatGnf(voucher.tariff)}</dd>
      </div>
      <div>
        <dt className="text-label-md text-muted-foreground">Part assureur / part patient</dt>
        <dd className="tabular text-body-md text-on-surface">
          {formatGnf(voucher.insurerShare)} / {formatGnf(voucher.patientShare)}
        </dd>
      </div>
    </dl>
  );
}

function Blocked({ reason }: { reason: string }) {
  return (
    <p className="text-body-sm text-on-surface bg-surface-container flex items-center gap-2 rounded-lg p-3">
      <Info className="size-4 shrink-0" aria-hidden />
      {reason}
    </p>
  );
}

/** Valider / Rejeter, hidden when neither applies, disabled with the reason when one does not. */
function Actions({
  validate,
  reject,
  onValidate,
  onReject,
}: {
  validate: ActionGate;
  reject: ActionGate;
  onValidate: () => void;
  onReject: () => void;
}) {
  if (!validate.allowed && !reject.allowed) return <Blocked reason={validate.reason} />;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button disabled={!validate.allowed} onClick={onValidate}>
          <Check aria-hidden /> Valider
        </Button>
        <Button variant="outline" disabled={!reject.allowed} onClick={onReject}>
          <X aria-hidden /> Rejeter
        </Button>
      </div>
      {!validate.allowed && <Blocked reason={validate.reason} />}
      {!reject.allowed && <Blocked reason={reject.reason} />}
    </div>
  );
}

/** What both dialogs need: the claim or voucher id and the amount claimed from the insurer. */
type Decidable = { id: string; claimed: Gnf };

function ValidateDialog({
  target,
  open,
  onOpenChange,
}: {
  target: Decidable;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { decideClaim } = useStore();
  const claimed = target.claimed;
  const [amount, setAmount] = useState(String(claimed));
  const [error, setError] = useState<string | null>(null);

  function close(next: boolean) {
    if (!next) {
      setAmount(String(claimed));
      setError(null);
    }
    onOpenChange(next);
  }

  async function confirm() {
    const value = Number(amount.replace(/\s/g, ''));
    if (!Number.isInteger(value) || value <= 0) {
      return setError('Le montant validé doit être un nombre entier positif de francs.');
    }
    // Lowering only: the mock API refuses a higher amount too.
    if (value > claimed) return setError('Le montant validé ne peut pas dépasser le montant réclamé.');
    const r = await decideClaim(target.id, { approved: true, amount: gnf(value) });
    if (!r.ok) return setError(r.reason);
    toast.success(`${target.id} validée pour ${formatGnf(gnf(value))}.`);
    close(false);
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Valider {target.id}</DialogTitle>
          <DialogDescription>
            Montant réclamé : <span className="tabular">{formatGnf(claimed)}</span>. Le montant validé peut seulement être
            réduit.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="approved-amount">Montant validé (GNF)</Label>
          <Input
            id="approved-amount"
            type="number"
            inputMode="numeric"
            min={1}
            max={claimed}
            step={1}
            className="tabular"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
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
          <Button variant="outline" onClick={() => close(false)}>
            Annuler
          </Button>
          <Button onClick={confirm}>Valider</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RejectDialog({
  target,
  payeeLabel,
  open,
  onOpenChange,
}: {
  target: Decidable;
  payeeLabel: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { decideClaim, rejectionCodes } = useStore();
  const [code, setCode] = useState<string>('');
  const labelOf = (c: string) => rejectionCodes.find((r) => r.code === c)?.label ?? c;
  const [error, setError] = useState<string | null>(null);

  function close(next: boolean) {
    if (!next) {
      setCode('');
      setError(null);
    }
    onOpenChange(next);
  }

  async function confirm() {
    if (!code) return setError('Un motif de rejet est obligatoire.');
    const r = await decideClaim(target.id, { approved: false, rejectionCode: code });
    if (!r.ok) return setError(r.reason);
    toast.success(`${target.id} rejetée : ${labelOf(code)}.`);
    close(false);
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rejeter {target.id}</DialogTitle>
          <DialogDescription>Choisissez le motif de rejet ; il sera communiqué {payeeLabel}.</DialogDescription>
        </DialogHeader>
        <fieldset className="flex flex-col gap-2" aria-invalid={error ? true : undefined}>
          <legend className="text-label-md text-muted-foreground mb-1">Motif de rejet</legend>
          {rejectionCodes.map(({ code: c }) => (
            <label key={c} className="text-body-md text-on-surface border-border flex cursor-pointer items-center gap-3 rounded-lg border p-3">
              <input type="radio" name="rejection-code" value={c} checked={code === c} onChange={() => setCode(c)} />
              {labelOf(c)}
            </label>
          ))}
        </fieldset>
        {error && (
          <p role="alert" className="text-destructive text-body-sm">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>
            Annuler
          </Button>
          <Button variant="destructive" onClick={confirm}>
            Rejeter
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function lineAuthorisation(detail: PharmacyClaimDetail, lineId: string, authorisationNumber?: string, requires?: boolean) {
  if (!requires) return '—';
  if (authorisationNumber) return `Accordé · ${authorisationNumber}`;
  const decision = detail.claim.authorisations?.[lineId];
  if (decision && !decision.approved) return `Refusé · ${decision.reason ?? ''}`;
  return 'En attente';
}

function PharmacyDetail({ detail }: { detail: PharmacyClaimDetail }) {
  const [validating, setValidating] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const { claim } = detail;

  return (
    <>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-display-lg text-on-surface tabular">{claim.id}</h1>
        <ClaimStatusBadge status={claim.claimStatus} />
      </header>
      <p className="text-body-md text-muted-foreground">
        {claim.pharmacy.name} · soumise le {formatDate(claim.submittedAt)}
        {claim.decidedAt && claim.decidedBy && ` · décidée le ${formatDate(claim.decidedAt)} par ${claim.decidedBy}`}
        {detail.rejectionLabel && ` · motif : ${detail.rejectionLabel}`}
        {claim.reimbursementBatch && ` · payée le ${formatDate(claim.reimbursementBatch.paidAt)} (${claim.reimbursementBatch.reference})`}
      </p>

      <Section id="decision" title="Décision">
        <Actions
          validate={detail.actions.validate}
          reject={detail.actions.reject}
          onValidate={() => setValidating(true)}
          onReject={() => setRejecting(true)}
        />
      </Section>

      <Section id="fraude" title="Signaux de fraude">
        <Signals signals={detail.signals} />
      </Section>

      <Section id="montants" title="Montants">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <Amount label="Montant total" value={detail.totalAmount} />
          <Amount label="Montant réclamé" value={claim.amountClaimed} />
          <Amount label={claim.amountApproved !== undefined ? 'Part assureur validée' : 'Part assureur'} value={detail.insurerShare} />
          <Amount label="Part patient" value={detail.patientShare} />
        </dl>
        <p className="text-label-md text-muted-foreground">
          Paiement de la part patient : {claim.patientPaymentProof.reference} ·{' '}
          <span className="tabular">{formatGnf(claim.patientPaymentProof.amount)}</span>
        </p>
      </Section>

      <Section id="assure" title="Assuré et bénéficiaire">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-3">
          <div>
            <dt className="text-label-md text-muted-foreground">Assuré principal</dt>
            <dd className="text-body-md text-on-surface">
              <Link href={`/assures/${claim.memberId}`} className="text-primary underline-offset-4 hover:underline">
                {detail.memberName}
              </Link>
            </dd>
          </div>
          <div>
            <dt className="text-label-md text-muted-foreground">Bénéficiaire des soins</dt>
            <dd className="text-body-md text-on-surface">{detail.beneficiaryName}</dd>
          </div>
          <div>
            <dt className="text-label-md text-muted-foreground">N° d’assuré · police</dt>
            <dd className="tabular text-body-md text-on-surface">
              {claim.member.memberNumber} · {claim.member.policyNumber}
            </dd>
          </div>
        </dl>
      </Section>

      <Section id="ordonnance" title="Ordonnance">
        <ul className="flex flex-wrap gap-3">
          {claim.prescriptionImageUris.map((uri) => (
            <PrescriptionImage key={uri} uri={uri} />
          ))}
        </ul>
      </Section>

      <Section id="lignes" title="Lignes délivrées">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Médicament</TableHead>
              <TableHead className="text-right">Quantité</TableHead>
              <TableHead className="text-right">Prix unitaire</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Taux</TableHead>
              <TableHead>Accord préalable</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {claim.dispensedLines.map((l) => (
              <TableRow key={l.id}>
                <TableCell>
                  {l.label}
                  {l.refusedByPatient && <p className="text-label-md text-muted-foreground">Refusée par le patient</p>}
                </TableCell>
                <TableCell className="tabular text-right">{l.quantity}</TableCell>
                <TableCell className="tabular text-right">{formatGnf(l.unitPrice)}</TableCell>
                <TableCell className="tabular text-right">{formatGnf(gnf(l.unitPrice * l.quantity))}</TableCell>
                <TableCell className="tabular text-right">{formatRate(l.coverageRate)}</TableCell>
                <TableCell>{lineAuthorisation(detail, l.id, l.authorisationNumber, l.requiresPriorAuthorisation)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>

      <Section id="preuve" title="Preuve de délivrance">
        <ProofOfDelivery proof={detail.proof} />
      </Section>

      <Section id="bon" title="Bon de prise en charge lié">
        {detail.voucher ? (
          <VoucherSummary voucher={detail.voucher} />
        ) : (
          <p className="text-body-md text-muted-foreground">Aucun bon lié à cette ordonnance.</p>
        )}
      </Section>

      <ValidateDialog target={{ id: claim.id, claimed: claim.amountClaimed }} open={validating} onOpenChange={setValidating} />
      <RejectDialog
        target={{ id: claim.id, claimed: claim.amountClaimed }}
        payeeLabel="à la pharmacie"
        open={rejecting}
        onOpenChange={setRejecting}
      />
    </>
  );
}

function EstablishmentDetail({ detail }: { detail: EstablishmentClaimDetail }) {
  const { voucher } = detail;
  const [validating, setValidating] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const target = { id: voucher.id, claimed: voucher.insurerShare };
  return (
    <>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-display-lg text-on-surface tabular">{voucher.id}</h1>
        <ClaimStatusBadge status={voucher.status} />
      </header>
      <p className="text-body-md text-muted-foreground">
        {voucher.establishmentName} · bon émis le {formatDate(voucher.issuedAt)} · {CLAIM_STATUS_LABEL[voucher.status]}
        {voucher.decidedAt && voucher.decidedBy && ` · décidé le ${formatDate(voucher.decidedAt)} par ${voucher.decidedBy}`}
        {voucher.rejectionLabel && ` · motif : ${voucher.rejectionLabel}`}
        {voucher.reimbursementBatch &&
          ` · payé le ${formatDate(voucher.reimbursementBatch.paidAt)} (${voucher.reimbursementBatch.reference})`}
      </p>
      <Section id="decision" title="Décision">
        <Actions
          validate={detail.actions.validate}
          reject={detail.actions.reject}
          onValidate={() => setValidating(true)}
          onReject={() => setRejecting(true)}
        />
      </Section>
      <Section id="montants" title="Montants">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <Amount label="Tarif de l’acte" value={voucher.tariff} />
          <Amount label="Montant réclamé" value={voucher.insurerShare} />
          <Amount
            label={voucher.amountApproved !== undefined ? 'Part assureur validée' : 'Part assureur'}
            value={voucher.amountApproved ?? voucher.insurerShare}
          />
          <Amount label="Part patient" value={voucher.patientShare} />
        </dl>
        <p className="text-label-md text-muted-foreground">
          Preuve de soins : {voucher.status === 'a_soumettre' ? 'aucune, le bon n’a pas été utilisé.' : 'bon utilisé à l’établissement.'}
        </p>
      </Section>
      <Section id="fraude" title="Signaux de fraude">
        <Signals signals={detail.signals} />
      </Section>
      <Section id="assure" title="Assuré et bénéficiaire">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          <div>
            <dt className="text-label-md text-muted-foreground">Assuré principal</dt>
            <dd className="text-body-md text-on-surface">
              <Link href={`/assures/${voucher.memberId}`} className="text-primary underline-offset-4 hover:underline">
                {voucher.memberName}
              </Link>
            </dd>
          </div>
          <div>
            <dt className="text-label-md text-muted-foreground">Bénéficiaire des soins</dt>
            <dd className="text-body-md text-on-surface">{voucher.beneficiaryName}</dd>
          </div>
        </dl>
      </Section>
      <Section id="bon" title="Bon de prise en charge">
        <VoucherSummary voucher={voucher} />
      </Section>
      <Section id="liees" title="Réclamations de pharmacie liées">
        {detail.linkedClaimIds.length === 0 ? (
          <p className="text-body-md text-muted-foreground">Aucune ordonnance de cette consultation n’a été facturée.</p>
        ) : (
          <ul className="flex flex-wrap gap-3">
            {detail.linkedClaimIds.map((id) => (
              <li key={id}>
                <Link href={`/reclamations/${id}`} className="text-primary tabular underline-offset-4 hover:underline">
                  {id}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <ValidateDialog target={target} open={validating} onOpenChange={setValidating} />
      <RejectDialog target={target} payeeLabel="à l’établissement" open={rejecting} onOpenChange={setRejecting} />
    </>
  );
}

export function ClaimDetail({ detail }: { detail: ClaimDetailData }) {
  return detail.source === 'pharmacie' ? <PharmacyDetail detail={detail} /> : <EstablishmentDetail detail={detail} />;
}
