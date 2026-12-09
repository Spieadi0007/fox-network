import { formatDateTime, formatMoney, humanize } from "@/lib/format";
import { getAuthUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import {
  getAllClientRequests,
  approveRequest,
  rejectRequest,
} from "@fox/supabase/actions/client-requests";
import { Inbox, Check, X } from "lucide-react";
import { SubmitButton } from "@/components/ui/submit-button";
import { PageHeader } from "@/components/page-header";

type RequestRow = {
  id: string;
  name: string;
  status: string;
  approval_status: string;
  priority: string;
  category: string | null;
  estimated_cost: number | null;
  description: string | null;
  created_at: string;
  location: { name: string | null; city: string | null } | null;
  organization: { name: string | null } | null;
};

const APPROVAL_STYLE: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-red-50 text-red-700 border-red-200",
};

const APPROVAL_LABEL: Record<string, string> = {
  pending: "Pending approval",
  approved: "Approved",
  rejected: "Rejected",
};

const PRIORITY_LABEL: Record<string, string> = {
  low: "Relaxed",
  medium: "Standard",
  high: "Urgent",
  critical: "Emergency",
};

function formatDate(iso: string) {
  return formatDateTime(iso) ?? "—";
}

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ done?: string }>;
}) {
  const user = await getAuthUser();
  if (!user || !user.organizationId) redirect("/signin");
  const { done } = await searchParams;

  const { data } = await getAllClientRequests();
  const requests = (data ?? []) as RequestRow[];

  return (
    <div className="px-[26px] pb-10 pt-[22px]">
      <PageHeader
        title="Client requests"
        count={requests.length}
        description="Every intervention requested across all companies."
      />

      {done && (
        <div className="mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          {done}
        </div>
      )}

      {requests.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-stone-300 bg-white px-6 py-16 text-center">
          <Inbox className="mx-auto h-8 w-8 text-stone-300" />
          <p className="mt-3 text-sm font-medium text-stone-700">
            No requests yet
          </p>
          <p className="mt-1 text-xs text-stone-400">
            Client-submitted interventions will appear here. If you expect to
            see requests but don&apos;t, your account needs{" "}
            <code className="font-mono">fox_staff = true</code>.
          </p>
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto rounded-xl border border-stone-200 bg-white">
          {/* Nine columns do not fit a laptop beside the sidebar, so the table
              scrolls rather than clipping. Decision stays pinned to the right:
              approving is the whole point of this screen, and it was the
              column being cut off. */}
          <table className="w-full min-w-[1000px] text-[13.5px]">
            <thead className="border-b border-stone-200 bg-stone-50/70">
              <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-400">
                <th className="px-3.5 py-2.5">Company</th>
                <th className="px-3.5 py-2.5">Request</th>
                <th className="px-3.5 py-2.5">Location</th>
                <th className="px-3.5 py-2.5">Network</th>
                <th className="px-3.5 py-2.5">SLA</th>
                <th className="px-3.5 py-2.5">Approval</th>
                <th className="px-3.5 py-2.5 text-right">Price</th>
                <th className="px-3.5 py-2.5 text-right">Submitted</th>
                <th className="sticky right-0 z-10 border-l border-stone-200 bg-stone-50 px-3.5 py-2.5 text-right">
                  Decision
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {requests.map((r) => (
                <tr key={r.id} className="text-sm">
                  <td className="px-3.5 py-2.5 font-medium text-stone-900">
                    {r.organization?.name ?? "—"}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <p className="font-medium text-stone-800">{r.name.replace(/^\w/, (c) => c.toUpperCase())}</p>
                    {r.description && (
                      <p className="mt-0.5 max-w-xs truncate text-xs text-stone-500">
                        {r.description}
                      </p>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5 text-stone-600">
                    {r.location?.name ?? "—"}
                    {r.location?.city ? (
                      <span className="text-stone-400">, {r.location.city}</span>
                    ) : null}
                  </td>
                  <td className="px-3.5 py-2.5 text-stone-600">
                    {r.category ? humanize(r.category) : "—"}
                  </td>
                  <td className="px-3.5 py-2.5 text-stone-600">
                    {PRIORITY_LABEL[r.priority] ?? r.priority}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <span
                      className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                        APPROVAL_STYLE[r.approval_status] ??
                        "border-stone-200 bg-stone-50 text-stone-600"
                      }`}
                    >
                      {APPROVAL_LABEL[r.approval_status] ?? r.approval_status}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-2.5 text-right font-mono text-stone-700">
                    {r.estimated_cost != null
                      ? formatMoney(r.estimated_cost)
                      : "—"}
                  </td>
                  <td className="px-3.5 py-2.5 text-right text-xs text-stone-500">
                    {formatDate(r.created_at)}
                  </td>
                  <td className="sticky right-0 z-10 border-l border-stone-100 bg-white px-3.5 py-2.5">
                    {r.approval_status === "pending" ? (
                      <div className="flex items-center justify-end gap-2">
                        <form action={approveRequest}>
                          <input type="hidden" name="request_id" value={r.id} />
                          <SubmitButton
                            pendingLabel="Approving…"
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-emerald-700"
                          >
                            <Check className="h-3 w-3" />
                            Approve
                          </SubmitButton>
                        </form>
                        <form action={rejectRequest}>
                          <input type="hidden" name="request_id" value={r.id} />
                          <SubmitButton
                            pendingLabel="Rejecting…"
                            className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-[11px] font-medium text-stone-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                          >
                            <X className="h-3 w-3" />
                            Reject
                          </SubmitButton>
                        </form>
                      </div>
                    ) : (
                      <p className="text-right text-[11px] text-stone-400">
                        {APPROVAL_LABEL[r.approval_status]}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
