import { AlertTriangle } from 'lucide-react';

import { Badge } from '@doctoli/console-ui/badge';

/**
 * A claim is part of a fraud signal. Information for the reviewer only: the
 * badge never changes what the claim screen allows.
 */
export function FraudBadge({ title }: { title?: string }) {
  return (
    <Badge variant="warning" title={title}>
      <AlertTriangle aria-hidden />
      Alerte
    </Badge>
  );
}
