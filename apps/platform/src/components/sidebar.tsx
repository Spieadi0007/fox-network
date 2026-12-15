"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * The staff dashboard's left rail, laid out like the FoxPlatform design:
 * plain text links in labelled groups, each list showing how many records it
 * holds. The groups follow the work rather than the database — what is
 * happening (Operations), what it is billed (Finance), who and what does it
 * (Resources), and how the work is described (Catalogue).
 */

export type NavCounts = Partial<
  Record<"actions" | "projects" | "locations" | "assets" | "members", number>
>;

type NavItem = {
  href: string;
  label: string;
  count?: keyof NavCounts;
  /** Highlight for every path under this prefix, not just the href. */
  prefix?: string;
  exact?: boolean;
};

type NavGroup = { heading: string; items: NavItem[]; foxStaffOnly?: boolean };

const GROUPS: NavGroup[] = [
  {
    heading: "Operations",
    items: [
      { href: "/dashboard", label: "Overview", exact: true },
      { href: "/dashboard/map", label: "Live map" },
      { href: "/dashboard/dispatch", label: "Dispatch" },
      { href: "/dashboard/requests", label: "Requests" },
      { href: "/dashboard/actions", label: "Actions", count: "actions" },
      { href: "/dashboard/projects", label: "Projects", count: "projects" },
      { href: "/dashboard/locations", label: "Locations", count: "locations" },
      { href: "/dashboard/assets", label: "Assets", count: "assets" },
    ],
  },
  {
    heading: "Finance",
    foxStaffOnly: true,
    items: [
      { href: "/dashboard/invoices", label: "Invoices" },
      { href: "/dashboard/pricing", label: "Price lists" },
    ],
  },
  {
    heading: "Resources",
    items: [
      { href: "/dashboard/resources/technicians", label: "Technicians" },
      { href: "/dashboard/resources/teams", label: "Teams" },
      { href: "/dashboard/resources/vans", label: "Vans & warehouses" },
      { href: "/dashboard/settings/parts", label: "Spare parts" },
      { href: "/dashboard/members", label: "Members", count: "members" },
    ],
  },
  {
    heading: "Catalogue",
    items: [
      { href: "/dashboard/settings/service-types", label: "Service types" },
      { href: "/dashboard/settings/workflows", label: "Action templates" },
      { href: "/dashboard/settings/custom-fields", label: "Custom fields" },
      { href: "/dashboard/settings/field-options", label: "Field options" },
      { href: "/dashboard/resources/certifications", label: "Certifications" },
    ],
  },
  {
    heading: "Settings",
    items: [{ href: "/dashboard/organization", label: "Organization" }],
  },
];

export function Sidebar({
  counts,
  foxStaff = false,
}: {
  counts: NavCounts;
  /** Invoices are raised by FoxNetwork, so the Finance group is theirs alone. */
  foxStaff?: boolean;
}) {
  const pathname = usePathname();

  function isActive(item: NavItem) {
    if (item.exact) return pathname === item.href;
    const base = item.prefix ?? item.href;
    return pathname === base || pathname.startsWith(`${base}/`);
  }

  return (
    <aside className="scrollbar-thin overflow-y-auto border-r border-stone-200 bg-stone-50/70 px-2.5 pb-6 pt-2">
      <nav>
        {GROUPS.filter((g) => !g.foxStaffOnly || foxStaff).map((group) => (
          <div key={group.heading}>
            <p className="px-2.5 pb-1.5 pt-4 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-stone-400">
              {group.heading}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = isActive(item);
                const n = item.count ? counts[item.count] : undefined;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center justify-between rounded-lg px-2.5 py-[7px] text-sm font-medium transition-colors ${
                        active
                          ? "bg-stone-900/[0.06] text-stone-900"
                          : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                      }`}
                    >
                      <span className="truncate">{item.label}</span>
                      {n != null && (
                        <span
                          className={`text-[11px] font-semibold tabular-nums ${
                            active ? "text-stone-500" : "text-stone-400"
                          }`}
                        >
                          {n}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}
