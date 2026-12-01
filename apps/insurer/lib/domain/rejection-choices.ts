import type { RejectionCode } from '@/lib/domain/types';

/** The fixed list offered when rejecting, in this order. */
export const REJECTION_CHOICES: RejectionCode[] = [
  'ordonnance_invalide',
  'doublon',
  'hors_garantie',
  'preuve_insuffisante',
  'plafond_atteint',
];
