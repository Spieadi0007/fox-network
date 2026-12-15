import { clientPrices } from "../client-prices";
import { redirect, notFound } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { getAuthUser } from "@/lib/auth";
import { slaDeadline } from "@fox/shared";
import { formatDateTime, formatMoney, humanize } from "@/lib/format";
import {
  AlertTriangle,
  Building2,
  CheckSquare,
  CircleCheck,
  CircleX,
  MessageSquare,
  Wrench,
} from "lucide-react";
import { EditRequestForm } from "./edit-request-form";
import {
  RequestPill,
  Badge,
  Card,
  ElevatedCard,
  EmptyBox,
  FieldBlock,
  Notice,
  PageHeader,
  Row,
  SLA_OPTIONS,
  SectionLabel,
  TIER_BY_PRIORITY,
  networkLabel,
  requestTitle,
} from "../../portal-ui";

type Step = {
  id: string;
  step_label: string;
  section_title: string;
  is_failure: boolean;
  completed_at: string | null;
};

/**
 * One request, as the client sees it (issue #31).
 *
 * Three columns: what was done on the left, the problem in the middle (the
 * reason the page exists, so it's the raised card), who and where on the
 * right, and the closing comment underneath. While the request is pending
 * the same layout holds inputs instead of values, so editing and reading look
 * like the same page.
 *
 * Field mapping: Problem is what the client typed (`description`); the
 * detailed description is our team's write-up (`notes`); the comment is the
 * note left when the work was closed (`completion_notes`).
 */
export default async function ClientRequestDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  const { id } = await params;
  const { error, success } = await searchParams;

  // Identity from the headers middleware set — no round trip.
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/client/signin");

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const orgId = user.organizationId;
  if (!orgId) redirect("/client/signin");

  const { data: action } = await db
    .from("actions")
    .select(
      "id, name, description, notes, completion_notes, status, approval_status, priority, action_type, estimated_cost, scheduled_start, actual_end, created_at, location_id, asset_id, organization_id, location:locations(name, address, city, state, zip_code, country, contact_name, contact_phone, contact_email)",
    )
    .eq("id", id)
    .single();

  if (!action || action.organization_id !== orgId) notFound();

  const [assetRes, orgRes, entriesRes] = await Promise.all([
    action.asset_id
      ? db.from("assets").select("name").eq("id", action.asset_id).limit(1)
      : Promise.resolve({ data: [] }),
    db.from("organizations").select("network_type").eq("id", orgId).single(),
    db.from("action_entries").select("id").eq("action_id", action.id),
  ]);
  const asset: { name: string | null } | null = assetRes.data?.[0] ?? null;
  const networkType = (orgRes.data?.network_type as string) || "other";

  // The steps the technician worked through on site, across every visit.
  const entryIds: string[] = (entriesRes.data ?? []).map((e: { id: string }) => e.id);
  let steps: Step[] = [];
  if (entryIds.length > 0) {
    const { data } = await db
      .from("action_entry_steps")
      .select("id, step_label, section_title, is_failure, completed_at")
      .in("entry_id", entryIds)
      .order("section_position")
      .order("step_position");
    steps = data ?? [];
  } else if (action.approval_status === "approved") {
    // Once approved, the work happens on Fox's copy of the job, which this
    // client can't read directly; the database hands over just its steps.
    const { data } = await db.rpc("client_request_steps", { p_request: action.id });
    steps = data ?? [];
  }

  const loc = (action.location as Record<string, string | null> | null) ?? {};
  const isPending = action.approval_status === "pending";
  const currentTier = TIER_BY_PRIORITY[action.priority] ?? "standard";
  const tierLabel = SLA_OPTIONS.find((o) => o.value === currentTier)?.label;
  // The SLA promise in plain words: when a technician will be on site by.
  // Shown while the job is open; the request's own created_at is when the
  // client asked, which is where the clock starts.
  const slaDue =
    action.status !== "completed" && action.status !== "cancelled"
      ? slaDeadline(action.created_at, action.priority)
      : null;
  const networkText = networkLabel(networkType) ?? "Other";
  const scheduled = formatDateTime(action.scheduled_start);

  const sub =
    action.approval_status === "rejected"
      ? "This request was rejected. Contact your maintenance manager for details."
      : isPending
        ? "Pending approval — you can still edit the details below."
        : action.approval_status === "approved" && action.status === "completed"
          ? `Completed${action.actual_end ? ` on ${formatDateTime(action.actual_end)}` : ""}. The technician's steps and comment are below.`
          : action.approval_status === "approved" && action.status === "in_progress"
            ? "A technician is working on this now."
        : action.approval_status === "approved"
          ? scheduled
            ? `Approved and scheduled for ${scheduled}. It can no longer be edited.`
            : "Approved — we'll confirm a visit date shortly. It can no longer be edited."
          : "This request can no longer be edited.";

  const detailedAction = (
    <Card>
      <SectionLabel icon={CheckSquare}>Detailed action</SectionLabel>
      {steps.length === 0 ? (
        <EmptyBox>No action steps added yet.</EmptyBox>
      ) : (
        <ul className="flex flex-col">
          {steps.map((s) => (
            <li key={s.id} className="flex items-start gap-2.5 border-b border-portal-border-soft py-2.5 last:border-b-0">
              {s.is_failure ? (
                <CircleX className="mt-0.5 h-4 w-4 shrink-0 text-portal-bad" />
              ) : s.completed_at ? (
                <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-portal-good" />
              ) : (
                <span className="mt-[3px] h-3.5 w-3.5 shrink-0 rounded-full border-2 border-portal-muted" />
              )}
              <span className="text-[14px] leading-snug text-portal-text">{s.step_label}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );

  const comment = (
    <Card>
      <SectionLabel icon={MessageSquare}>Comment</SectionLabel>
      {action.completion_notes ? (
        <p className="whitespace-pre-line text-[15px] leading-relaxed text-portal-text">{action.completion_notes}</p>
      ) : (
        <EmptyBox className="text-[15px]">No comment added yet.</EmptyBox>
      )}
    </Card>
  );

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        back={{ href: "/client/requests", label: "Back to requests" }}
        title={requestTitle(action.name)}
        pill={<RequestPill approval={action.approval_status} status={action.status} scheduledStart={action.scheduled_start} />}
        sub={sub}
      />

      {error && <Notice tone="error">{error}</Notice>}
      {success && <Notice tone="success">{success}</Notice>}

      {isPending ? (
        <EditRequestForm
          prices={await clientPrices()}
          requestId={action.id}
          networkText={networkText}
          defaults={{
            asset_label: asset?.name ?? "",
            problem_description: action.description ?? "",
            site_name: loc.name ?? "",
            address: loc.address ?? "",
            city: loc.city ?? "",
            zip_code: loc.zip_code ?? "",
            state: loc.state ?? "",
            country: loc.country ?? "FR",
            service_type: action.action_type ?? "maintenance",
            sla_tier: currentTier,
          }}
          detailedAction={detailedAction}
          comment={comment}
        />
      ) : (
        <>
          <div className="grid items-start gap-6 lg:grid-cols-[270px_1fr_300px]">
            <div className="order-2 lg:order-none">{detailedAction}</div>

            <div className="order-first lg:order-none">
              <ElevatedCard>
                <SectionLabel icon={AlertTriangle} accent>
                  Problem &amp; description
                </SectionLabel>
                <FieldBlock label="Problem">
                  {action.description ? (
                    <div className="whitespace-pre-line text-[23px] font-bold tracking-[-0.01em] text-portal-text">{action.description}</div>
                  ) : (
                    <div className="text-base italic text-portal-muted">No problem described.</div>
                  )}
                </FieldBlock>
                <FieldBlock label="Description">
                  {action.notes ? (
                    <div className="whitespace-pre-line text-base leading-[1.65] text-portal-text">{action.notes}</div>
                  ) : (
                    <div className="text-base italic text-portal-muted">No detailed description provided yet.</div>
                  )}
                </FieldBlock>
              </ElevatedCard>
            </div>

            <div className="order-1 flex flex-col gap-6 lg:order-none">
              <Card>
                <SectionLabel icon={Building2}>Client</SectionLabel>
                <Row label="Site" value={loc.name} />
                <Row label="Contact person" value={loc.contact_name} />
                <Row label="Phone" value={loc.contact_phone} />
                <Row label="Email" value={loc.contact_email} />
                <Row label="Address" value={loc.address} />
                <Row label="City" value={loc.city} />
                <Row label="Region / state" value={loc.state} />
                <Row label="Postal code" value={loc.zip_code} />
              </Card>

              <Card>
                <SectionLabel icon={Wrench}>Asset</SectionLabel>
                <Row label="Asset" value={asset?.name} />
                <Row label="Network type" value={networkText} />
                <Row label="Service type" value={action.action_type ? <Badge>{humanize(action.action_type)}</Badge> : null} />
                <Row label="SLA tier" value={tierLabel} />
                {slaDue && (
                  <Row label="Technician on site by" value={formatDateTime(slaDue.toISOString())} />
                )}
                <Row label="Price" value={formatMoney(action.estimated_cost)} />
                <Row label="Scheduled" value={scheduled} empty="Not scheduled yet" />
              </Card>
            </div>
          </div>

          {comment}
        </>
      )}
    </div>
  );
}
