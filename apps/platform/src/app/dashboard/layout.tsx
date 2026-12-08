import { redirect } from "next/navigation";
import { getAuthUser } from "@/lib/auth";
import { getOrganization } from "@fox/supabase/actions/organizations";
import { createServerClient } from "@fox/supabase/client/server";
import { Sidebar, type NavCounts } from "@/components/sidebar";
import { TopBar } from "@/components/top-bar";

/** Tables whose size the sidebar shows beside their link. */
const COUNTED = {
  actions: "actions",
  projects: "projects",
  locations: "locations",
  assets: "assets",
  members: "profiles",
} as const;

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getAuthUser();

  if (!user || !user.organizationId) {
    redirect("/signin");
  }
  const orgId = user.organizationId;

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;

  // Head-only counts: no rows come back, just the size of each list.
  const countEntries = Object.entries(COUNTED).map(async ([key, table]) => {
    const { count } = await db
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId);
    return [key, count ?? undefined] as const;
  });

  const [{ data: org }, { data: profile }, ...counted] = await Promise.all([
    getOrganization(orgId),
    // Not in the middleware headers, so it costs one read. Only the sidebar
    // uses it — every invoice route checks fox_staff for itself.
    db.from("profiles").select("fox_staff").eq("id", user.id).single(),
    ...countEntries,
  ]);

  const counts: NavCounts = Object.fromEntries(
    counted.filter(([, n]) => n != null),
  );

  return (
    <div className="grid h-screen grid-cols-[232px_minmax(0,1fr)] grid-rows-[56px_minmax(0,1fr)] bg-white">
      <TopBar
        user={{ email: user.email, role: user.role }}
        org={org ? { name: org.name, logoUrl: org.logo_url } : null}
        canCreate={user.role === "admin" || user.role === "manager"}
      />
      <Sidebar counts={counts} foxStaff={!!profile?.fox_staff} />
      <main className="min-w-0 overflow-y-auto">{children}</main>
    </div>
  );
}
