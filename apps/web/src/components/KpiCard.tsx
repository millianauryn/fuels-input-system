// Kartu KPI ringkas per Stitch ringkasan_armada (card-elevated).
import type { ReactNode } from 'react';

export function KpiCard({
  label,
  value,
  icon,
  iconClassName = 'text-light-outline',
}: {
  label: string;
  value: ReactNode;
  icon: string;
  iconClassName?: string;
}) {
  return (
    <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-5 flex flex-col justify-between gap-gutter-sm shadow-sm">
      <header className="flex items-center justify-between gap-gutter-sm">
        <h2 className="font-body text-body-sm text-light-on-surface-variant">{label}</h2>
        <span className={`material-symbols-outlined text-headline-sm shrink-0 ${iconClassName}`} aria-hidden="true">
          {icon}
        </span>
      </header>
      <p className="font-headline text-headline-lg text-light-on-surface tabular-nums">{value}</p>
    </article>
  );
}

export default KpiCard;
