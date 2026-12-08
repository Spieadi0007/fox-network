import type { ReactNode } from "react";
import Link from "next/link";

/**
 * Building blocks for the dashboard's pages in the FoxPlatform layout: a
 * record opens with its title, code and status, a row of fact chips (where it
 * is, what it belongs to), then its fields in a two-column grid of small
 * labels over values. Lists and records share the same buttons.
 */

export const btnPrimary =
  "inline-flex h-9 items-center gap-1.5 rounded-lg bg-stone-900 px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-stone-800 disabled:opacity-50";
export const btnSecondary =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3.5 text-[13px] font-medium text-stone-700 transition-colors hover:bg-stone-50 hover:text-stone-900 disabled:opacity-50";

/** Every dashboard page sits in the same padded column. */
export function Page({ children }: { children: ReactNode }) {
  return <div className="space-y-5 px-[26px] pb-10 pt-[22px]">{children}</div>;
}

/** A record's code (ACT-0006, LOC-0012), monospaced like the design's IDs. */
export function CodeChip({ code }: { code: string }) {
  return (
    <span className="rounded-md border border-stone-200 bg-stone-50 px-2 py-0.5 font-mono text-[11.5px] font-medium text-stone-600">
      {code}
    </span>
  );
}

/** "Location: Voltaris La Défense" — one fact about the record, linked when it can be. */
export function FactChip({
  label,
  children,
  href,
}: {
  label: string;
  children: ReactNode;
  href?: string;
}) {
  const value = href ? (
    <Link href={href} className="font-semibold text-stone-900 hover:underline">
      {children}
    </Link>
  ) : (
    <span className="font-semibold text-stone-900">{children}</span>
  );
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs text-stone-500">
      <span className="font-medium">{label}:</span>
      {value}
    </span>
  );
}

export function FactChips({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}

/** A bordered white panel; with a title it reads as a section of the record. */
export function Panel({
  title,
  action,
  children,
  flush = false,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  /** No inner padding: for a table that runs to the panel's edges. */
  flush?: boolean;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-stone-200 bg-white">
      {title && (
        <div className="flex items-center justify-between gap-3 border-b border-stone-100 bg-stone-50/60 px-4 py-2.5">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-500">
            {title}
          </h2>
          {action}
        </div>
      )}
      <div className={flush ? "" : "p-4"}>{children}</div>
    </section>
  );
}

export function FieldGrid({ children }: { children: ReactNode }) {
  return <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">{children}</dl>;
}

/** One labelled value. Empty values show a dash rather than disappearing. */
export function Field({
  label,
  children,
  full = false,
}: {
  label: string;
  children?: ReactNode;
  /** Span both columns: descriptions, notes, anything long. */
  full?: boolean;
}) {
  const empty = children == null || children === "" || children === false;
  return (
    <div className={full ? "sm:col-span-2" : ""}>
      <dt className="text-xs font-semibold text-stone-500">{label}</dt>
      <dd className="mt-1 text-sm text-stone-900">
        {empty ? <span className="text-stone-300">—</span> : children}
      </dd>
    </div>
  );
}

export function TextBlock({ children }: { children: ReactNode }) {
  return <p className="whitespace-pre-wrap leading-relaxed text-stone-700">{children}</p>;
}

/** Link to another record, coloured like the design's relation cells. */
export function RecordLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-fox-orange hover:underline">
      {children}
    </Link>
  );
}

/** Small tables inside a record (its actions, its assets), styled like the main lists. */
export const miniTable = {
  table: "w-full min-w-[560px] text-[13.5px]",
  headRow: "border-b border-stone-200 bg-stone-50/70 text-left",
  th: "px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-400",
  row: "border-b border-stone-100 last:border-0",
  td: "px-3.5 py-2.5 text-stone-700",
  code: "px-3.5 py-2.5 font-mono text-xs text-stone-500",
};

export function EmptyRow({ children }: { children: ReactNode }) {
  return <p className="px-4 py-6 text-center text-sm text-stone-400">{children}</p>;
}
