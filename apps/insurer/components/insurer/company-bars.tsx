import { formatGnf } from '@doctoli/domain/money';

import type { CompanyConsumption } from '@/lib/domain/dashboard';

/**
 * Horizontal bars in plain HTML/CSS. One series, so one colour (the theme's
 * primary, which has high contrast on the card surface); every bar carries its
 * amount as text and the table beside it repeats the numbers.
 */
export function CompanyBars({ rows }: { rows: CompanyConsumption[] }) {
  const max = Math.max(1, ...rows.map((r) => r.insurerShare));
  return (
    <ul className="flex flex-col gap-3" aria-label="Consommation par entreprise">
      {rows.map((r) => (
        <li key={r.companyId} className="flex flex-col gap-1">
          <div className="text-body-sm flex items-baseline justify-between gap-3">
            <span className="text-on-surface">{r.companyName}</span>
            <span className="tabular text-on-surface font-semibold">{formatGnf(r.insurerShare)}</span>
          </div>
          <div className="bg-surface-container-high h-3 w-full rounded-full" aria-hidden>
            <div
              className="bg-primary h-full rounded-full"
              style={{ width: `${Math.max(2, Math.round((r.insurerShare / max) * 100))}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
