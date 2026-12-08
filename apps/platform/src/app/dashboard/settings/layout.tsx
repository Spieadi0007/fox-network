"use client";

import { usePathname } from "next/navigation";
import { PageHeader } from "@/components/page-header";

/**
 * Each settings page has its own entry in the sidebar (Catalogue, and Spare
 * parts under Resources), so instead of a tab strip this only gives the page
 * its title and a line on what it is for.
 */
const PAGES: Record<string, { title: string; description: string }> = {
  "/dashboard/settings/service-types": {
    title: "Service types",
    description: "The kinds of work you do, the fields each one collects, and the SOPs technicians follow.",
  },
  "/dashboard/settings/workflows": {
    title: "Action templates",
    description: "Ready-made step lists you can start an action from.",
  },
  "/dashboard/settings/custom-fields": {
    title: "Custom fields",
    description: "Extra fields on locations, projects, actions and assets.",
  },
  "/dashboard/settings/field-options": {
    title: "Field options",
    description: "The choices offered in dropdowns across the platform.",
  },
  "/dashboard/settings/parts": {
    title: "Spare parts",
    description: "The parts catalogue technicians draw from on site.",
  },
};

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const page = PAGES[pathname];

  return (
    <div>
      {page && (
        <div className="px-[26px] pt-[22px]">
          <PageHeader title={page.title} description={page.description} />
        </div>
      )}
      {children}
    </div>
  );
}
