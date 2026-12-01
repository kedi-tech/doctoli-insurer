import type { Bps } from '@doctoli/domain/money';

/** 8000 bps -> "80 %" (French spacing, non-breaking). */
export function formatRate(rate: Bps): string {
  return `${(rate / 100).toLocaleString('fr-FR')} %`;
}

/** dd/mm/yyyy, in UTC. */
export function formatDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

/** dd/mm/yyyy HH:mm, in UTC. */
export function formatDateTime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${formatDate(d)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** 'YYYY-MM' to "novembre 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, 1)).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export const CLAIM_STATUS_LABEL: Record<string, string> = {
  a_soumettre: 'À soumettre',
  soumise: 'Soumise',
  validee: 'Validée',
  payee: 'Payée',
  rejetee: 'Rejetée',
};

export const VOUCHER_STATUS_LABEL: Record<string, string> = {
  emis: 'Émis',
  utilise: 'Utilisé',
  annule: 'Annulé',
};

export const KIND_LABEL = { hopital: 'Hôpital', clinique: 'Clinique', pharmacie: 'Pharmacie' } as const;
