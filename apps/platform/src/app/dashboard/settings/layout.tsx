"use client";

import { usePathname } from "next/navigation";
import { PageHeader } from "@/components/page-header";

/**
 * Each settings page has its own entry in the sidebar (Catalogue, and Spare
 * parts under Resources), so instead of a tab strip this only gives the page
 * its title.
 */
// Each page opens with its own line on what it is for, so only the title is set here.
const PAGES: Record<string, string> = {
  "/dashboard/settings/service-types": "Service types",
  "/dashboard/settings/workflows": "Action templates",
  "/dashboard/settings/custom-fields": "Custom fields",
  "/dashboard/settings/field-options": "Field options",
  "/dashboard/settings/parts": "Spare parts",
};

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const title = PAGES[pathname];

  return (
    <div>
      {title && (
        <div className="px-[26px] pt-[22px]">
          <PageHeader title={title} />
        </div>
      )}
      {children}
    </div>
  );
}
