import { getAuthUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createServerClient } from "@fox/supabase/client/server";
import { getLocations } from "@fox/supabase/actions/locations";
import { getProjects } from "@fox/supabase/actions/projects";
import { getActions } from "@fox/supabase/actions/actions";
import { getAssets } from "@fox/supabase/actions/assets";
import { getAllClientRequests } from "@fox/supabase/actions/client-requests";
import { getStaffInvoices } from "@fox/supabase/actions/staff-invoices";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { formatDay, formatMoney } from "@/lib/format";
import { MapPin, FolderKanban, Zap, Package, ArrowRight, CheckCircle2 } from "lucide-react";

type Row = Record<string, unknown>;

/** Projects that are still going somewhere: not finished, not called off. */
const OPEN_PROJECT = new Set(["draft", "planned", "active", "on_hold"]);
const OPEN_ACTION = new Set(["pending", "scheduled", "in_progress", "blocked"]);

export default async function DashboardPage() {
  const user = await getAuthUser();
  if (!user || !user.organizationId) redirect("/signin");

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: profile } = await db
    .from("profiles")
    .select("fox_staff")
    .eq("id", user.id)
    .single();
  const foxStaff = !!profile?.fox_staff;

  const [
    { data: locations },
    { data: projects },
    { data: actions },
    { data: assets },
    requests,
    invoices,
  ] = await Promise.all([
    getLocations(user.organizationId),
    getProjects(user.organizationId),
    getActions(user.organizationId),
    getAssets(user.organizationId),
    // Both of these are Fox-staff only and redirect anyone else away.
    foxStaff ? getAllClientRequests() : Promise.resolve({ data: [] }),
    foxStaff ? getStaffInvoices() : Promise.resolve([]),
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const allActions = (actions ?? []) as Row[];
  const openActions = allActions.filter((a) => OPEN_ACTION.has(a.status as string));
  const openProjects = ((projects ?? []) as Row[]).filter((p) => OPEN_PROJECT.has(p.status as string));

  const pendingRequests = ((requests.data ?? []) as Row[]).filter((r) => r.approval_status === "pending");
  const unassigned = openActions.filter((a) => !a.assigned_to);
  const overdueActions = openActions.filter((a) => a.due_date && (a.due_date as string).slice(0, 10) < today);
  const overdueInvoices = invoices.filter((i) => i.is_overdue);
  const overdueTotal = overdueInvoices.reduce((sum, i) => sum + i.amount_cents, 0);

  const cards = [
    { label: "Locations", count: locations?.length ?? 0, href: "/dashboard/locations", icon: MapPin, color: "text-emerald-500", bg: "bg-emerald-50" },
    { label: "Open projects", count: openProjects.length, href: "/dashboard/projects", icon: FolderKanban, color: "text-sky-500", bg: "bg-sky-50" },
    { label: "Open actions", count: openActions.length, href: "/dashboard/actions", icon: Zap, color: "text-amber-500", bg: "bg-amber-50" },
    { label: "Assets", count: assets?.length ?? 0, href: "/dashboard/assets", icon: Package, color: "text-violet-500", bg: "bg-violet-50" },
  ];

  // What someone should act on today, most urgent first. Empty items are
  // left out, so a quiet day shows a short list rather than rows of zeros.
  const attention = [
    foxStaff && pendingRequests.length > 0 && {
      label: `${pendingRequests.length} client ${pendingRequests.length === 1 ? "request waits" : "requests wait"} for approval`,
      href: "/dashboard/requests",
      tone: "amber",
    },
    foxStaff && overdueInvoices.length > 0 && {
      label: `${overdueInvoices.length} overdue ${overdueInvoices.length === 1 ? "invoice" : "invoices"} · ${formatMoney(overdueTotal, { cents: true })}`,
      href: "/dashboard/invoices",
      tone: "red",
    },
    overdueActions.length > 0 && {
      label: `${overdueActions.length} ${overdueActions.length === 1 ? "action is" : "actions are"} past their due date`,
      href: "/dashboard/actions",
      tone: "red",
    },
    unassigned.length > 0 && {
      label: `${unassigned.length} open ${unassigned.length === 1 ? "action has" : "actions have"} no technician`,
      href: "/dashboard/actions",
      tone: "stone",
    },
  ].filter(Boolean) as { label: string; href: string; tone: "amber" | "red" | "stone" }[];

  const dot = { amber: "bg-amber-400", red: "bg-red-500", stone: "bg-stone-300" };

  const recent = [...allActions]
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, 6);

  return (
    <div className="space-y-5 px-[26px] pb-10 pt-[22px]">
      <PageHeader title="Overview" description="What needs you today, and the latest work across your organization." />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              href={card.href}
              className="group rounded-xl border border-stone-200 bg-white px-4 py-3.5 transition-colors hover:border-stone-300 hover:bg-stone-50/60"
            >
              <div className="flex items-start justify-between">
                <p className="text-[26px] font-bold leading-none tracking-tight tabular-nums text-stone-900">{card.count}</p>
                <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${card.bg}`}>
                  <Icon className={`h-4 w-4 ${card.color}`} />
                </div>
              </div>
              <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-400 group-hover:text-stone-500">
                {card.label}
              </p>
            </Link>
          );
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section className="rounded-xl border border-stone-200 bg-white">
          <h2 className="border-b border-stone-100 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-500">
            Needs attention
          </h2>
          {attention.length === 0 ? (
            <div className="flex items-center gap-2.5 px-4 py-5 text-sm text-stone-500">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              Nothing waiting on you.
            </div>
          ) : (
            <ul className="divide-y divide-stone-100">
              {attention.map((item) => (
                <li key={item.label}>
                  <Link href={item.href} className="group flex items-center gap-3 px-4 py-3 text-sm text-stone-700 hover:bg-stone-50">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${dot[item.tone]}`} />
                    <span className="flex-1">{item.label}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-stone-300 transition-transform group-hover:translate-x-0.5 group-hover:text-stone-500" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-stone-200 bg-white">
          <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-500">Latest actions</h2>
            <Link href="/dashboard/actions" className="text-xs font-medium text-stone-500 hover:text-stone-900">
              View all
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className="px-4 py-5 text-sm text-stone-500">No actions yet.</p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {recent.map((a) => {
                const loc = (a.locations as { name?: string } | null)?.name;
                return (
                  <li key={a.id as string}>
                    <Link href={`/dashboard/actions/${a.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-stone-50">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-medium text-stone-900">{a.name as string}</p>
                        <p className="truncate text-xs text-stone-400">
                          {[loc, formatDay(a.created_at as string)].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <StatusBadge value={a.status as string} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
