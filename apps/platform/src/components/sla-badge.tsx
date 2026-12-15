import type { SlaState } from "@fox/shared";

const TONE: Record<SlaState["tone"], string> = {
  good: "bg-green-50 text-green-700",
  warn: "bg-amber-50 text-amber-700",
  bad: "bg-red-50 text-red-700",
  neutral: "bg-stone-100 text-stone-600",
};

/** The SLA as a small pill: "6 h left", "Overdue 2 h", "SLA met". */
export function SlaBadge({ state }: { state: SlaState }) {
  return (
    <span
      title={`SLA deadline ${state.deadline.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`}
      className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium ${TONE[state.tone]}`}
    >
      {state.label}
    </span>
  );
}
