import type { ReactNode } from "react";

/**
 * A page's title row, as in the FoxPlatform design: the title with its record
 * count beside it, a one-line description underneath, and the page's actions
 * on the right.
 */
export function PageHeader({
  title,
  count,
  description,
  action,
  badges,
}: {
  title: string;
  /** How many records the page lists; shown muted beside the title. */
  count?: number;
  description?: string;
  action?: ReactNode;
  /** Chips beside the title on a record page: its code, its status. */
  badges?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <h1 className="font-[family-name:var(--font-heading)] text-[22px] font-bold tracking-[-0.01em] text-stone-900">
            {title}
          </h1>
          {count != null && (
            <span className="text-[15px] font-semibold tabular-nums text-stone-400">{count}</span>
          )}
          {badges}
        </div>
        {description && <p className="mt-1 text-[12.5px] text-stone-500">{description}</p>}
      </div>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </div>
  );
}
