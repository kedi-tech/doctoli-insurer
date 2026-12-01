'use client';

import { AuthorisationRow } from '@/components/insurer/authorisation-row';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@doctoli/console-ui/table';
import { canVerifyRights } from '@/lib/domain/permissions';
import { useStaff } from '@/lib/session';
import { useStore } from '@/lib/store';

export default function AuthorisationsPage() {
  const { account } = useStaff();
  const { authorisationRows } = useStore();
  const permission = canVerifyRights(account.role);

  return (
    <div className="p-container-margin gap-stack-lg mx-auto flex w-full max-w-[1440px] flex-col">
      <header>
        <h1 className="text-display-lg text-on-surface">Autorisations</h1>
        <p className="text-body-md text-muted-foreground">
          Lignes d’ordonnance en attente d’accord préalable. Un refus retire la ligne de la prise en charge et le montant
          réclamé est recalculé.
        </p>
      </header>
      {!permission.allowed && (
        <p className="bg-surface-container text-on-surface text-body-sm rounded-lg p-3">{permission.reason}</p>
      )}
      <section className="surface-card flex flex-col gap-4 p-5" aria-label="Accords préalables en attente">
        {authorisationRows.length === 0 ? (
          <p className="text-body-md text-muted-foreground">Aucune autorisation en attente.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Médicament</TableHead>
                <TableHead className="text-right">Quantité</TableHead>
                <TableHead className="text-right">Prix</TableHead>
                <TableHead>Assuré</TableHead>
                <TableHead>Bénéficiaire</TableHead>
                <TableHead>Pharmacie</TableHead>
                <TableHead>Décision</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {authorisationRows.map((r) => (
                <AuthorisationRow key={`${r.claimId}-${r.lineId}`} row={r} allowed={permission.allowed} />
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
