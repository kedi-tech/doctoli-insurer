'use client';

import { useMemo, useState } from 'react';

import { formatGnf, gnf } from '@doctoli/domain/money';

import { MonthPicker } from '@/components/insurer/month-picker';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@doctoli/console-ui/table';
import { monthOf } from '@/lib/domain/dashboard';
import { monthLabel } from '@/lib/format';
import { useStore } from '@/lib/store';

/** Read-only: companies are data inside the portal, they have no login. */
export default function CompaniesPage() {
  const store = useStore();
  const [month, setMonth] = useState(() => monthOf(new Date()));

  // Ruling A: an aggregate from the store, never the raw claim records.
  const rows = useMemo(() => {
    const consumption = store.consumptionByMonth[month] ?? [];
    return store.companies.map((c) => {
      const found = consumption.find((x) => x.companyId === c.id);
      return {
        id: c.id,
        name: c.name,
        sector: c.sector,
        memberCount: store.members.filter((m) => m.companyId === c.id).length,
        claimCount: found?.claimCount ?? 0,
        insurerShare: found?.insurerShare ?? gnf(0),
      };
    });
  }, [store.members, store.companies, store.consumptionByMonth, month]);

  return (
    <div className="p-container-margin gap-stack-lg mx-auto flex w-full max-w-[1440px] flex-col">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-display-lg text-on-surface">Entreprises</h1>
          <p className="text-body-md text-muted-foreground">
            Consommation par entreprise souscriptrice. Les entreprises n’ont pas d’accès au portail.
          </p>
        </div>
        <MonthPicker value={month} onChange={setMonth} />
      </header>
      <div className="surface-card p-5">
        <Table>
          <TableCaption month={month} />
          <TableHeader>
            <TableRow>
              <TableHead>Entreprise</TableHead>
              <TableHead>Secteur</TableHead>
              <TableHead className="text-right">Assurés</TableHead>
              <TableHead className="text-right">Réclamations</TableHead>
              <TableHead className="text-right">Part assureur</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell>{r.name}</TableCell>
                <TableCell>{r.sector}</TableCell>
                <TableCell className="tabular text-right">{r.memberCount}</TableCell>
                <TableCell className="tabular text-right">{r.claimCount}</TableCell>
                <TableCell className="tabular text-right">{formatGnf(r.insurerShare)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function TableCaption({ month }: { month: string }) {
  return <caption className="text-label-md text-muted-foreground pb-2 text-left">Consommation de {monthLabel(month)}</caption>;
}
