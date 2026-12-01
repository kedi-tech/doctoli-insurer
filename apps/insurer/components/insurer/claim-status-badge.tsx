import { Banknote, CheckCircle2, Clock, Send, XCircle } from 'lucide-react';

import type { ClaimStatus } from '@doctoli/domain/dto';

import { Badge } from '@doctoli/console-ui/badge';
import { CLAIM_STATUS_LABEL } from '@/lib/format';

const META = {
  a_soumettre: { variant: 'secondary', Icon: Clock },
  soumise: { variant: 'info', Icon: Send },
  validee: { variant: 'success', Icon: CheckCircle2 },
  rejetee: { variant: 'danger', Icon: XCircle },
  payee: { variant: 'default', Icon: Banknote },
} as const;

export const CLAIM_STATUS_ICON = {
  a_soumettre: META.a_soumettre.Icon,
  soumise: META.soumise.Icon,
  validee: META.validee.Icon,
  rejetee: META.rejetee.Icon,
  payee: META.payee.Icon,
} as const;

/** A claim status: always an icon and the word, never colour alone. */
export function ClaimStatusBadge({ status }: { status: ClaimStatus }) {
  const { variant, Icon } = META[status];
  return (
    <Badge variant={variant}>
      <Icon aria-hidden />
      {CLAIM_STATUS_LABEL[status]}
    </Badge>
  );
}
