import { getAuthUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getActions } from "@fox/supabase/actions/actions";
import { getTablePreferences, getSavedViews } from "@fox/supabase/actions/preferences";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { ActionsClient } from "./actions-client";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { FeatureTips } from "@/components/feature-tips";

export default async function ActionsPage() {
  const user = await getAuthUser();
  if (!user || !user.organizationId) redirect("/signin");

  const [{ data: actions }, { data: columnConfig }, { data: savedViews }] = await Promise.all([
    getActions(user.organizationId),
    getTablePreferences("actions"),
    getSavedViews("actions"),
  ]);
  const canCreate = user.role === "admin" || user.role === "manager";

  return (
    <div className="space-y-5 px-[26px] pb-10 pt-[22px]">
      <PageHeader
        title="Actions"
        count={actions?.length ?? 0}
        description="Individual tasks and field visits across your projects."
        action={
          <div className="flex items-center gap-2">
            <FeatureTips userRole={user.role} />
            {canCreate ? (
              <Link href="/dashboard/actions/new">
                <Button className="h-9 rounded-lg bg-stone-900 px-3.5 text-[13px] font-semibold text-white hover:bg-stone-800">
                  <Plus className="mr-1.5 h-4 w-4" />
                  Add Action
                </Button>
              </Link>
            ) : null}
          </div>
        }
      />
      {actions && actions.length > 0 ? (
        <ActionsClient actions={actions} initialColumnConfig={columnConfig} savedViews={savedViews} userId={user.id} userRole={user.role} />
      ) : (
        <EmptyState
          title="No actions yet"
          description="Create your first action to start tracking tasks."
          action={
            canCreate ? (
              <Link href="/dashboard/actions/new">
                <Button className="h-9 rounded-lg bg-stone-900 px-3.5 text-[13px] font-semibold text-white hover:bg-stone-800">
                  <Plus className="mr-1.5 h-4 w-4" />
                  Add Action
                </Button>
              </Link>
            ) : undefined
          }
        />
      )}
    </div>
  );
}
