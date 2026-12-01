'use client';

import Link from 'next/link';
import { use } from 'react';
import { ArrowLeft } from 'lucide-react';

import { remainingCeiling } from '@doctoli/domain/coverage';
import { formatGnf } from '@doctoli/domain/money';

import { CeilingBar } from '@/components/insurer/ceiling-bar';
import { RightsBadge } from '@/components/insurer/rights-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@doctoli/console-ui/table';
import { CLAIM_STATUS_LABEL, formatDate, formatRate, VOUCHER_STATUS_LABEL } from '@/lib/format';
import { useStore } from '@/lib/store';

export default function MemberDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { members, claims, vouchers, network } = useStore();
  const member = members.find((m) => m.id === decodeURIComponent(id));

  if (!member) {
    return (
      <div className="p-container-margin mx-auto w-full max-w-[1440px]">
        <p className="text-body-md text-on-surface">Assuré introuvable.</p>
        <Link href="/assures" className="text-primary text-body-md underline">
          Retour aux assurés
        </Link>
      </div>
    );
  }

  const name = member.beneficiaries[0]?.fullName ?? member.memberNumber;
  const memberClaims = claims.filter((c) => c.memberId === member.id);
  const memberVouchers = vouchers.filter((v) => v.memberId === member.id);
  const nameOf = (beneficiaryId: string) =>
    member.beneficiaries.find((b) => b.id === beneficiaryId)?.fullName ?? beneficiaryId;

  return (
    <div className="p-container-margin gap-stack-lg mx-auto flex w-full max-w-[1440px] flex-col">
      <Link href="/assures" className="text-primary text-body-sm flex items-center gap-1 hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Assurés
      </Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-display-lg text-on-surface">{name}</h1>
        <RightsBadge status={member.status} />
      </header>
      <p className="text-body-md text-muted-foreground">
        {member.companyName ?? 'Sans entreprise'} · n° d’assuré {member.memberNumber} · police {member.policyNumber} ·
        valide jusqu’au {formatDate(member.validUntil)}
      </p>

      <section className="surface-card flex flex-col gap-3 p-5" aria-labelledby="plafond">
        <h2 id="plafond" className="text-title-md text-on-surface">
          Plafond annuel : {formatGnf(member.annualCeiling)}
        </h2>
        <CeilingBar consumed={member.consumed} ceiling={member.annualCeiling} remaining={remainingCeiling(member)} />
      </section>

      <section className="surface-card flex flex-col gap-3 p-5" aria-labelledby="ayants">
        <h2 id="ayants" className="text-title-md text-on-surface">
          Ayants droit
        </h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nom</TableHead>
              <TableHead>Lien</TableHead>
              <TableHead className="text-right">Taux de prise en charge</TableHead>
              <TableHead className="text-right">Valide jusqu’au</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {member.beneficiaries.map((b) => (
              <TableRow key={b.id}>
                <TableCell>{b.fullName}</TableCell>
                <TableCell className="capitalize">{b.relation}</TableCell>
                <TableCell className="tabular text-right">{formatRate(b.coverageRateBps)}</TableCell>
                <TableCell className="tabular text-right">{formatDate(member.validUntil)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <section className="surface-card flex flex-col gap-3 p-5" aria-labelledby="reclamations">
        <h2 id="reclamations" className="text-title-md text-on-surface">
          Réclamations
        </h2>
        {memberClaims.length === 0 ? (
          <p className="text-body-md text-muted-foreground">Aucune réclamation.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>N°</TableHead>
                <TableHead>Bénéficiaire</TableHead>
                <TableHead>Pharmacie</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead className="text-right">Part assureur</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {memberClaims.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>{c.id}</TableCell>
                  <TableCell>{nameOf(c.beneficiaryId)}</TableCell>
                  <TableCell>{c.pharmacy.name}</TableCell>
                  <TableCell>{CLAIM_STATUS_LABEL[c.claimStatus] ?? c.claimStatus}</TableCell>
                  <TableCell className="tabular text-right">{formatGnf(c.amountApproved ?? c.amountClaimed)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="surface-card flex flex-col gap-3 p-5" aria-labelledby="bons">
        <h2 id="bons" className="text-title-md text-on-surface">
          Bons de prise en charge
        </h2>
        {memberVouchers.length === 0 ? (
          <p className="text-body-md text-muted-foreground">Aucun bon.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Acte</TableHead>
                <TableHead>Établissement</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead className="text-right">Part assureur</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {memberVouchers.map((v) => (
                <TableRow key={v.id}>
                  <TableCell>{v.act}</TableCell>
                  <TableCell>{network.find((e) => e.id === v.establishmentId)?.name ?? v.establishmentId}</TableCell>
                  <TableCell className="tabular">{formatDate(v.issuedAt)}</TableCell>
                  <TableCell>{VOUCHER_STATUS_LABEL[v.status] ?? v.status}</TableCell>
                  <TableCell className="tabular text-right">{formatGnf(v.insurerShare)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
