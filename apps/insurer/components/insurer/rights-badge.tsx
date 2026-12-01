import { CheckCircle2, Clock, Hourglass, XCircle } from 'lucide-react';

import type { RightsStatus } from '@doctoli/domain/coverage';

import { Badge } from '@doctoli/console-ui/badge';

const META = {
  en_attente: { label: 'En attente', variant: 'warning', Icon: Hourglass },
  verifie: { label: 'Vérifié', variant: 'success', Icon: CheckCircle2 },
  refuse: { label: 'Refusé', variant: 'danger', Icon: XCircle },
  expire: { label: 'Expiré', variant: 'secondary', Icon: Clock },
} as const;

export const RIGHTS_LABELS: Record<RightsStatus, string> = {
  en_attente: 'En attente',
  verifie: 'Vérifié',
  refuse: 'Refusé',
  expire: 'Expiré',
};

export function RightsBadge({ status }: { status: RightsStatus }) {
  const { label, variant, Icon } = META[status];
  return (
    <Badge variant={variant}>
      <Icon aria-hidden />
      {label}
    </Badge>
  );
}
