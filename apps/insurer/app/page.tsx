'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, ReceiptText, Users, Wallet } from 'lucide-react';

import { formatGnf } from '@doctoli/domain/money';

import { CompanyBars } from '@/components/insurer/company-bars';
import { MonthPicker } from '@/components/insurer/month-picker';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@doctoli/console-ui/table';
import { monthOf } from '@/lib/domain/dashboard';
import { monthLabel } from '@/lib/format';
import { useStaff } from '@/lib/session';
import { useStore } from '@/lib/store';

const EMPTY = 'Aucune consommation sur cette période.';

export default function DashboardPage() {
  const { account, insurer } = useStaff();
  const { dashboard: counts, consumptionByMonth, topMembersByMonth } = useStore();
  const [month, setMonth] = useState(() => monthOf(new Date()));
  const companies = consumptionByMonth[month] ?? [];
  const top = topMembersByMonth[month] ?? [];

  const tiles = [
    { label: 'Réclamations à traiter', value: String(counts.claimsToProcess), icon: ReceiptText, href: '/reclamations' },
    { label: 'Alertes ouvertes', value: String(counts.openAlerts), icon: AlertTriangle, href: '/alertes' },
    { label: 'Montant à régler', value: formatGnf(counts.amountToSettle), icon: Wallet, href: '/bordereaux' },
    { label: 'Assurés actifs', value: String(counts.activeMembers), icon: Users, href: '/assures' },
  ];

  return (
    <div className="p-container-margin gap-stack-lg mx-auto flex w-full max-w-[1440px] flex-col">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-display-lg text-on-surface">Bonjour, {account.name}</h1>
          <p className="text-body-md text-muted-foreground">Tableau de bord de {insurer.name}</p>
        </div>
        <MonthPicker value={month} onChange={setMonth} />
      </header>

      <div className="gap-gutter grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className="surface-card flex items-center gap-3 p-5">
            <t.icon className="text-primary size-5 shrink-0" aria-hidden />
            <div>
              <p className="tabular text-headline-md text-on-surface">{t.value}</p>
              <p className="text-label-md text-muted-foreground">{t.label}</p>
            </div>
          </Link>
        ))}
      </div>

      <section className="surface-card flex flex-col gap-4 p-5" aria-labelledby="conso-title">
        <h2 id="conso-title" className="text-title-md text-on-surface">
          Consommation par entreprise <span className="text-muted-foreground font-normal">· {monthLabel(month)}</span>
        </h2>
        {companies.length === 0 ? (
          <p className="text-body-md text-muted-foreground">{EMPTY}</p>
        ) : (
          <>
            <CompanyBars rows={companies} />
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Entreprise</TableHead>
                  <TableHead className="text-right">Réclamations</TableHead>
                  <TableHead className="text-right">Assurés</TableHead>
                  <TableHead className="text-right">Part assureur</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {companies.map((c) => (
                  <TableRow key={c.companyId}>
                    <TableCell>{c.companyName}</TableCell>
                    <TableCell className="tabular text-right">{c.claimCount}</TableCell>
                    <TableCell className="tabular text-right">{c.memberCount}</TableCell>
                    <TableCell className="tabular text-right">{formatGnf(c.insurerShare)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </section>

      <section className="surface-card flex flex-col gap-4 p-5" aria-labelledby="top-title">
        <h2 id="top-title" className="text-title-md text-on-surface">
          Assurés les plus consommateurs <span className="text-muted-foreground font-normal">· {monthLabel(month)}</span>
        </h2>
        {top.length === 0 ? (
          <p className="text-body-md text-muted-foreground">{EMPTY}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Assuré</TableHead>
                <TableHead>Entreprise</TableHead>
                <TableHead className="text-right">Part assureur</TableHead>
                <TableHead className="text-right">Plafond utilisé sur l’année</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {top.map((m) => (
                <TableRow key={m.memberId}>
                  <TableCell>
                    <Link href={`/assures/${m.memberId}`} className="text-primary underline-offset-4 hover:underline">
                      {m.fullName}
                    </Link>
                  </TableCell>
                  <TableCell>{m.companyName}</TableCell>
                  <TableCell className="tabular text-right">{formatGnf(m.insurerShare)}</TableCell>
                  <TableCell className="tabular text-right">{m.ceilingUsedPct}&nbsp;%</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
