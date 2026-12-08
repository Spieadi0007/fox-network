import { getAuthUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getOrganization } from "@fox/supabase/actions/organizations";
import { OrganizationSettings } from "./organization-settings";
import { PageHeader } from "@/components/page-header";

export default async function OrganizationPage() {
  const user = await getAuthUser();
  if (!user || !user.organizationId) redirect("/signin");
  if (user.role !== "admin") redirect("/dashboard");

  const { data: org } = await getOrganization(user.organizationId);
  if (!org) redirect("/dashboard");

  return (
    <div className="px-[26px] pb-10 pt-[22px]">
      <PageHeader
        title="Organization"
        description="Manage your organization's profile and branding."
      />
      <div className="mt-6">
        <OrganizationSettings org={org} />
      </div>
    </div>
  );
}
