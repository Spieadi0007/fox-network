import { getAuthUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getLocations } from "@fox/supabase/actions/locations";
import { getProjects } from "@fox/supabase/actions/projects";
import { getActions } from "@fox/supabase/actions/actions";
import { getAssets } from "@fox/supabase/actions/assets";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { MapPin, FolderKanban, Zap, Package } from "lucide-react";

export default async function DashboardPage() {
  const user = await getAuthUser();
  if (!user || !user.organizationId) redirect("/signin");

  const [
    { data: locations },
    { data: projects },
    { data: actions },
    { data: assets },
  ] = await Promise.all([
    getLocations(user.organizationId),
    getProjects(user.organizationId),
    getActions(user.organizationId),
    getAssets(user.organizationId),
  ]);

  const activeProjects = projects?.filter((p: Record<string, string>) => p.status === "active") ?? [];
  const pendingActions = actions?.filter((a: Record<string, string>) => a.status === "pending" || a.status === "scheduled") ?? [];

  const cards = [
    {
      label: "Total Locations",
      count: locations?.length ?? 0,
      href: "/dashboard/locations",
      icon: MapPin,
      color: "text-emerald-500",
      bg: "bg-emerald-50",
    },
    {
      label: "Active Projects",
      count: activeProjects.length,
      href: "/dashboard/projects",
      icon: FolderKanban,
      color: "text-sky-500",
      bg: "bg-sky-50",
    },
    {
      label: "Pending Actions",
      count: pendingActions.length,
      href: "/dashboard/actions",
      icon: Zap,
      color: "text-amber-500",
      bg: "bg-amber-50",
    },
    {
      label: "Total Assets",
      count: assets?.length ?? 0,
      href: "/dashboard/assets",
      icon: Package,
      color: "text-violet-500",
      bg: "bg-violet-50",
    },
  ];

  return (
    <div className="space-y-5 px-[26px] pb-10 pt-[22px]">
      <PageHeader
        title="Overview"
        description={`Welcome back${user.email ? `, ${user.email}` : ""}. Everything your organization is tracking, at a glance.`}
      />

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
                <p className="text-[26px] font-bold leading-none tracking-tight tabular-nums text-stone-900">
                  {card.count.toLocaleString()}
                </p>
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
    </div>
  );
}
