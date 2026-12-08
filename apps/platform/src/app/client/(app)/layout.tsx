import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { getAuthUser } from "@/lib/auth";
import { ClientMobileNav, ClientSidebar } from "./client-sidebar";

export default async function ClientDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Identity comes from the headers middleware set, which already read it
  // to decide this request was allowed through. Asking Supabase again would
  // be two more round trips to Ireland for an answer we are holding.
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/client/signin");

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: org } = await (supabase as any)
    .from("organizations")
    .select("name")
    .eq("id", user.organizationId)
    .single();

  const orgName = (org?.name as string) ?? "Your company";

  return (
    <div className="flex min-h-screen bg-portal-bg text-portal-text">
      <ClientSidebar email={user.email} orgName={orgName} />
      <div className="flex min-w-0 flex-1 flex-col">
        <ClientMobileNav email={user.email} orgName={orgName} />
        {/* Phones get a narrower gutter: 40px a side is a fifth of the screen. */}
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-10 lg:px-10 lg:py-14">
          <div className="mx-auto max-w-[1180px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
