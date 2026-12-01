'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertCircle, Check, X } from 'lucide-react';
import { toast } from 'sonner';

import { remainingCeiling, rightsAt, type RightsStatus } from '@doctoli/domain/coverage';
import { formatGnf } from '@doctoli/domain/money';

import { RefuseDialog } from '@/components/insurer/refuse-dialog';
import { RIGHTS_LABELS, RightsBadge } from '@/components/insurer/rights-badge';
import { Badge } from '@doctoli/console-ui/badge';
import { Button } from '@doctoli/console-ui/button';
import { Input } from '@doctoli/console-ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@doctoli/console-ui/table';
import { canVerifyRights } from '@/lib/domain/permissions';
import type { CardReadingSnapshot, MemberRecord } from '@/lib/domain/types';
import { formatDate } from '@/lib/format';
import { useStaff } from '@/lib/session';
import { useStore } from '@/lib/store';

const FIELD_LABELS: Record<string, string> = {
  lastName: 'Nom',
  firstName: 'Prénom',
  insurerName: 'Assureur',
  companyName: 'Entreprise',
  memberNumber: 'N° d’assuré',
  validUntil: 'Valide jusqu’au',
};

function readingFields(r: CardReadingSnapshot): { key: string; label: string; value: string }[] {
  const raw: Record<string, string | undefined> = {
    lastName: r.lastName,
    firstName: r.firstName,
    insurerName: r.insurerName,
    companyName: r.companyName,
    memberNumber: r.memberNumber,
    validUntil: r.validUntil ? formatDate(r.validUntil) : undefined,
  };
  return Object.entries(raw)
    .filter(([, v]) => v !== undefined)
    .map(([key, value]) => ({ key, label: FIELD_LABELS[key]!, value: value! }));
}

function Confidence({ low }: { low: boolean }) {
  return low ? (
    <Badge variant="warning">
      <AlertCircle aria-hidden />À vérifier
    </Badge>
  ) : (
    <span className="text-label-md text-muted-foreground">Lecture sûre</span>
  );
}

function PendingCard({ member }: { member: MemberRecord }) {
  const { account } = useStaff();
  const { verifyEnrolment } = useStore();
  const [refusing, setRefusing] = useState(false);
  const allowed = canVerifyRights(account.role).allowed;
  const reading = member.enrolment?.reading;
  const name = member.beneficiaries[0]?.fullName ?? member.memberNumber;

  return (
    <article className="surface-card flex flex-col gap-3 p-5" aria-label={`Inscription de ${name}`}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-title-md text-on-surface">
            <Link href={`/assures/${member.id}`} className="hover:underline">
              {name}
            </Link>
          </h3>
          <p className="text-label-md text-muted-foreground">
            {member.memberNumber} · demandée le {member.enrolment ? formatDate(member.enrolment.submittedAt) : '—'}
          </p>
        </div>
        {reading && (
          <p className="text-label-md text-muted-foreground">
            Lecture de la carte : {reading.confidence === 'haute' ? 'confiance haute' : 'confiance basse'}
          </p>
        )}
      </header>

      {reading ? (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          {readingFields(reading).map((f) => (
            <div key={f.key} className="flex items-center justify-between gap-3">
              <div>
                <dt className="text-label-md text-muted-foreground">{f.label}</dt>
                <dd className="text-body-md text-on-surface">{f.value}</dd>
              </div>
              <Confidence low={reading.lowConfidenceFields?.includes(f.key) ?? false} />
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-body-sm text-muted-foreground">Saisie manuelle : aucune lecture de carte.</p>
      )}

      <div className="flex gap-2">
        <Button
          disabled={!allowed}
          onClick={async () => {
            const r = await verifyEnrolment(member.id, { approved: true });
            if (r.ok) toast.success(`${name} : droits vérifiés.`);
            else toast.error(r.reason);
          }}
        >
          <Check aria-hidden /> Vérifier
        </Button>
        <Button variant="outline" disabled={!allowed} onClick={() => setRefusing(true)}>
          <X aria-hidden /> Refuser
        </Button>
      </div>
      <RefuseDialog
        memberName={name}
        open={refusing}
        onOpenChange={setRefusing}
        onConfirm={async (reason) => {
          const r = await verifyEnrolment(member.id, { approved: false, reason });
          if (!r.ok) return r.reason;
          toast.success(`${name} : adhésion refusée.`);
          return null;
        }}
      />
    </article>
  );
}

function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const STATUSES: (RightsStatus | 'tous')[] = ['tous', 'en_attente', 'verifie', 'refuse', 'expire'];

export default function MembersPage() {
  const { members } = useStore();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<RightsStatus | 'tous'>('tous');
  // Read once per mount: the page judges every member's rights at the same instant.
  const [now] = useState(() => new Date());

  const pending = members.filter((m) => m.status === 'en_attente');
  const q = fold(query.trim());
  // The shared rule: any member past validUntil reads "expiré", whatever its
  // stored status (an en_attente card that lapsed included).
  const rows = members
    .map((m) => ({ m, shown: rightsAt(m, now) }))
    .filter(({ m, shown }) => {
      if (status !== 'tous' && shown !== status) return false;
      if (!q) return true;
      return [m.beneficiaries[0]?.fullName ?? '', m.memberNumber, m.policyNumber].some((v) => fold(v).includes(q));
    });

  return (
    <div className="p-container-margin gap-stack-lg mx-auto flex w-full max-w-[1440px] flex-col">
      <header>
        <h1 className="text-display-lg text-on-surface">Assurés</h1>
        <p className="text-body-md text-muted-foreground">
          Adhésions à vérifier, ayants droit, plafond restant et consommation par assuré.
        </p>
      </header>

      <section aria-labelledby="pending-title" className="flex flex-col gap-3">
        <h2 id="pending-title" className="text-title-md text-on-surface">
          Inscriptions en attente <span className="tabular text-muted-foreground font-normal">({pending.length})</span>
        </h2>
        {pending.length === 0 ? (
          <p className="text-body-md text-muted-foreground">Aucune inscription en attente.</p>
        ) : (
          pending.map((m) => <PendingCard key={m.id} member={m} />)
        )}
      </section>

      <section aria-labelledby="all-title" className="surface-card flex flex-col gap-4 p-5">
        <h2 id="all-title" className="text-title-md text-on-surface">
          Tous les assurés
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <Input
            type="search"
            aria-label="Rechercher un assuré"
            placeholder="Nom, n° d’assuré ou n° de police"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="max-w-sm"
          />
          <div role="group" aria-label="Filtrer par statut des droits" className="flex flex-wrap gap-2">
            {STATUSES.map((s) => (
              <Button
                key={s}
                size="sm"
                variant={status === s ? 'default' : 'outline'}
                aria-pressed={status === s}
                onClick={() => setStatus(s)}
              >
                {s === 'tous' ? 'Tous' : RIGHTS_LABELS[s]}
              </Button>
            ))}
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="text-body-md text-muted-foreground">Aucun assuré ne correspond.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Assuré</TableHead>
                <TableHead>Entreprise</TableHead>
                <TableHead>Droits</TableHead>
                <TableHead>Plafond annuel utilisé / restant</TableHead>
                <TableHead className="text-right">Ayants droit</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ m, shown }) => (
                <TableRow key={m.id}>
                  <TableCell>
                    <Link href={`/assures/${m.id}`} className="text-primary underline-offset-4 hover:underline">
                      {m.beneficiaries[0]?.fullName ?? m.memberNumber}
                    </Link>
                    <p className="text-label-md text-muted-foreground">{m.memberNumber}</p>
                  </TableCell>
                  <TableCell>{m.companyName ?? '—'}</TableCell>
                  <TableCell>
                    <RightsBadge status={shown} />
                  </TableCell>
                  <TableCell className="tabular">
                    {formatGnf(m.consumed)} / {formatGnf(remainingCeiling(m))}
                  </TableCell>
                  <TableCell className="tabular text-right">{m.beneficiaries.length}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
