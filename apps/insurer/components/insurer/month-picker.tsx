'use client';

import { Input } from '@doctoli/console-ui/input';

export function MonthPicker({ value, onChange }: { value: string; onChange: (m: string) => void }) {
  return (
    <label className="text-label-md text-muted-foreground flex items-center gap-2">
      Période
      <Input
        type="month"
        value={value}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="w-44"
      />
    </label>
  );
}
