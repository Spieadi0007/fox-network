"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Briefcase, History } from "lucide-react";

const TABS = [
  { href: "/technician", label: "My jobs", icon: Briefcase },
  { href: "/technician/history", label: "Job history", icon: History },
] as const;

/**
 * The technician's menu, as a phone-style tab bar along the bottom of the
 * column. It sits at the bottom rather than in the header so the header keeps
 * the fixed height the procedure's sticky progress bar is measured against.
 */
export function TechTabs() {
  const pathname = usePathname();
  const onHistory =
    pathname === "/technician/history" || pathname.startsWith("/technician/history/");

  return (
    <nav
      aria-label="Technician"
      className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-md border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
    >
      <ul className="grid grid-cols-2">
        {TABS.map((tab) => {
          const active = tab.href === "/technician/history" ? onHistory : !onHistory;
          const Icon = tab.icon;
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active ? "text-fox-orange" : "text-stone-400 hover:text-stone-700"
                }`}
              >
                <Icon className="h-5 w-5" />
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
