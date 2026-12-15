import type { ReactNode } from "react";
import { SubmitButton } from "@/components/ui/submit-button";

/** Shared bits for the Resources pages: plain server forms, styled alike. */

export const inputCls =
  "h-10 w-full rounded-lg border border-stone-200 bg-white px-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-400 focus:outline-none";
export const labelCls = "mb-1 block text-[12px] font-medium text-stone-500";
export const primaryBtn =
  "h-10 rounded-lg bg-stone-900 px-4 text-sm font-semibold text-white hover:bg-stone-800";
export const ghostBtn =
  "h-9 rounded-lg border border-stone-200 bg-white px-3 text-[13px] font-medium text-stone-700 hover:bg-stone-50";
export const dangerBtn = "text-[12px] font-medium text-red-600 hover:underline";

export const thCls = "px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-stone-400";
export const tdCls = "px-4 py-3 text-[13px] text-stone-700";

export function Notice({ success, error }: { success?: string; error?: string }) {
  if (!success && !error) return null;
  return (
    <div
      className={`rounded-xl border px-4 py-3 text-sm ${
        error ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"
      }`}
    >
      {error ?? success}
    </div>
  );
}

export function Card({ title, action, children }: { title?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-stone-200 bg-white">
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 border-b border-stone-100 px-5 py-3">
          <h2 className="text-[13px] font-semibold text-stone-900">{title}</h2>
          {action}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={className}>
      <span className={labelCls}>{label}</span>
      {children}
    </label>
  );
}

export function Save({ children = "Save", pending = "Saving…" }: { children?: ReactNode; pending?: string }) {
  return (
    <SubmitButton className={primaryBtn} pendingLabel={pending}>
      {children}
    </SubmitButton>
  );
}

export function Pill({ tone = "neutral", children }: { tone?: "good" | "warn" | "bad" | "neutral" | "info"; children: ReactNode }) {
  const c = {
    good: "bg-emerald-50 text-emerald-700",
    warn: "bg-amber-50 text-amber-700",
    bad: "bg-red-50 text-red-700",
    info: "bg-indigo-50 text-indigo-700",
    neutral: "bg-stone-100 text-stone-600",
  }[tone];
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${c}`}>{children}</span>;
}

/** A certification's standing on a given day. */
export function certStanding(expiresOn: string | null, today = new Date()): { tone: "good" | "warn" | "bad"; label: string } {
  if (!expiresOn) return { tone: "good", label: "No expiry" };
  const exp = new Date(`${expiresOn}T23:59:59`);
  const days = Math.floor((exp.getTime() - today.getTime()) / 86_400_000);
  const date = exp.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  if (days < 0) return { tone: "bad", label: `Expired ${date}` };
  if (days <= 60) return { tone: "warn", label: `Expires ${date}` };
  return { tone: "good", label: `Until ${date}` };
}

/** Migration 048 not run yet: say so instead of showing an empty page. */
export function NeedsMigration() {
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
      Run <code className="font-mono">048_resources.sql</code> in Supabase to turn on resources.
    </div>
  );
}

export const initialsOf = (name: string) =>
  name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
