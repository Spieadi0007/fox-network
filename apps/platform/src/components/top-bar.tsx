import Link from "next/link";
import { Plus } from "lucide-react";
import { signOut } from "@fox/supabase/auth/actions";
import { SubmitButton } from "@/components/ui/submit-button";

/**
 * The bar across the top of the staff dashboard, as in the FoxPlatform
 * design: the brand on the left over the sidebar, the organization as a pill
 * with the main action beside it, and who is signed in on the right.
 */
export function TopBar({
  user,
  org,
  canCreate,
}: {
  user: { email: string; role: string };
  org: { name: string; logoUrl: string | null } | null;
  canCreate: boolean;
}) {
  const orgInitial = (org?.name ?? "O")[0].toUpperCase();

  return (
    <header className="col-span-2 flex items-center gap-3.5 border-b border-stone-200 bg-white px-[18px]">
      <Link href="/dashboard" className="flex w-[196px] shrink-0 items-center gap-2">
        <img src="/fox-logo.png" alt="" className="h-5 w-5" />
        <span className="font-[family-name:var(--font-heading)] text-[17px] font-extrabold tracking-[-0.01em] text-stone-900">
          Fox<span className="text-fox-orange">Network</span>
        </span>
      </Link>

      <Link
        href="/dashboard/organization"
        className="flex min-w-0 items-center gap-2 rounded-full border border-stone-200 bg-stone-50 py-1 pl-1 pr-3.5 transition-colors hover:border-stone-300"
        title="Organization settings"
      >
        {org?.logoUrl ? (
          <img src={org.logoUrl} alt="" className="h-6 w-6 rounded-full object-cover" />
        ) : (
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-stone-900 text-[11px] font-bold text-white">
            {orgInitial}
          </span>
        )}
        <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-stone-400">
          Org
        </span>
        <span className="max-w-[220px] truncate text-sm font-medium text-stone-800">
          {org?.name ?? "Organization"}
        </span>
      </Link>

      {canCreate && (
        <Link
          href="/dashboard/actions/new"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-stone-900 px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-stone-800"
        >
          <Plus className="h-4 w-4" />
          New action
        </Link>
      )}

      <div className="flex-1" />

      <div className="flex items-center gap-3">
        <div className="hidden text-right sm:block">
          <p className="max-w-[220px] truncate text-[13px] font-medium text-stone-800">
            {user.email}
          </p>
          <p className="text-[11px] capitalize text-stone-400">{user.role}</p>
        </div>
        <form action={signOut}>
          <SubmitButton className="h-8 cursor-pointer rounded-lg border border-stone-200 px-3 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-50 hover:text-stone-900">
            Sign out
          </SubmitButton>
        </form>
      </div>
    </header>
  );
}
