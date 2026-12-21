/**
 * A medicine missing from the shared catalogue.
 *
 * Pharmacies propose, governance decides. The catalogue says which medicines
 * need a prescription, for every pharmacy at once, so no single counter may
 * write to it.
 */

import type { CatalogueItem } from './catalogue';
import type { Gnf } from './money';

export type ProposalStatus = 'en_attente' | 'approuve' | 'refuse';

export type MedicineDraft = {
  name: string;
  /** Form and packaging, e.g. `comprimé, boîte de 20`. */
  form: string;
  prescriptionRequired: boolean;
  unitPrice: Gnf;
  quantity: number;
};

export type MedicineProposal = MedicineDraft & {
  id: string;
  status: ProposalStatus;
  /** Why governance refused. */
  reason?: string;
  createdAt: Date;
};

export const MEDICINE_FORMS: readonly CatalogueItem['form'][] = [
  'comprimé',
  'gélule',
  'sirop',
  'sachet',
  'injectable',
  'pommade',
  'dispositif',
];

/** `comprimé` and `boîte de 20` → `comprimé, boîte de 20`, as the catalogue stores it. */
export function joinForm(form: string, packaging: string): string {
  return packaging.trim() ? `${form}, ${packaging.trim()}` : form;
}

/** A whole number of units typed at the counter; undefined when it is not one. */
export function parseQuantity(text: string): number | undefined {
  const digits = text.replace(/\s/g, '');
  return /^\d{1,5}$/.test(digits) ? Number(digits) : undefined;
}
