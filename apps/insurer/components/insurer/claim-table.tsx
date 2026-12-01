import Link from 'next/link';

import { formatGnf } from '@doctoli/domain/money';

import { ClaimStatusBadge } from '@/components/insurer/claim-status-badge';
import { FraudBadge } from '@/components/insurer/fraud-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@doctoli/console-ui/table';
import { SOURCE_LABEL, type ClaimRow } from '@/lib/domain/claims';
import { formatDate } from '@/lib/format';

export function ClaimTable({ rows }: { rows: ClaimRow[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>N°</TableHead>
          <TableHead>Assuré</TableHead>
          <TableHead>Bénéficiaire du paiement</TableHead>
          <TableHead className="text-right">Montant réclamé</TableHead>
          <TableHead>Date</TableHead>
          <TableHead>Statut</TableHead>
          <TableHead>Fraude</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.id}>
            <TableCell>
              <Link
                href={`/reclamations/${encodeURIComponent(r.id)}`}
                className="text-primary tabular underline-offset-4 hover:underline"
              >
                {r.id}
              </Link>
            </TableCell>
            <TableCell>
              {r.beneficiaryName}
              {r.beneficiaryName !== r.memberName && (
                <p className="text-label-md text-muted-foreground">Assuré principal : {r.memberName}</p>
              )}
            </TableCell>
            <TableCell>
              {r.payeeName}
              <p className="text-label-md text-muted-foreground">{SOURCE_LABEL[r.source]}</p>
            </TableCell>
            <TableCell className="tabular text-right">{formatGnf(r.amountClaimed)}</TableCell>
            <TableCell className="tabular">{formatDate(r.date)}</TableCell>
            <TableCell>
              <ClaimStatusBadge status={r.status} />
            </TableCell>
            <TableCell>{r.flagged ? <FraudBadge title="Signal de fraude à examiner" /> : null}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
