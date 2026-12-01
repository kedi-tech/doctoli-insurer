import { formatGnf, type Gnf } from '@doctoli/domain/money';

/** Plafond used vs remaining: a bar plus the numbers as text. */
export function CeilingBar({ consumed, ceiling, remaining }: { consumed: Gnf; ceiling: Gnf; remaining: Gnf }) {
  const pct = ceiling > 0 ? Math.min(100, Math.round((consumed / ceiling) * 100)) : 0;
  return (
    <div className="flex min-w-40 flex-col gap-1">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={`Plafond annuel utilisé sur l’année : ${pct} %`}
        className="bg-surface-container-high h-2 w-full overflow-hidden rounded-full"
      >
        <div className="bg-primary h-full rounded-full" style={{ width: `${pct}%` }} />
      </div>
      <p className="tabular text-label-md text-muted-foreground">
        {formatGnf(consumed)} utilisés ({pct}&nbsp;%) · {formatGnf(remaining)} restants
      </p>
    </div>
  );
}
