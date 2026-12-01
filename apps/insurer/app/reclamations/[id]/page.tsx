'use client';

import Link from 'next/link';
import { use } from 'react';
import { ArrowLeft } from 'lucide-react';

import { ClaimDetail } from '@/components/insurer/claim-detail';
import { useStore } from '@/lib/store';

export default function ClaimDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { claimDetails } = useStore();
  const detail = claimDetails[decodeURIComponent(id)];

  return (
    <div className="p-container-margin gap-stack-lg mx-auto flex w-full max-w-[1440px] flex-col">
      <Link href="/reclamations" className="text-primary text-body-sm flex items-center gap-1 hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Réclamations
      </Link>
      {detail ? (
        <ClaimDetail detail={detail} />
      ) : (
        <p className="text-body-md text-on-surface">Réclamation introuvable.</p>
      )}
    </div>
  );
}
