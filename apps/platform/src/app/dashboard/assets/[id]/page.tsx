import { formatDay, formatMoney } from "@/lib/format";
import { getAuthUser } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import { getAsset } from "@fox/supabase/actions/assets";
import { getFieldDefinitions } from "@fox/supabase/actions/custom-fields";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { CustomFieldsDisplay } from "@/components/custom-fields-renderer";
import {
  Page,
  CodeChip,
  FactChips,
  FactChip,
  Panel,
  FieldGrid,
  Field,
  TextBlock,
} from "@/components/record";
import { AssetDetailClient } from "./asset-detail-client";

const day = (v: string | null | undefined) => (v ? formatDay(v) : null);
const mono = (v: string | null | undefined) =>
  v ? <span className="font-mono text-[13px]">{v}</span> : null;

export default async function AssetDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getAuthUser();
  if (!user || !user.organizationId) redirect("/signin");

  const { id } = await params;
  const [{ data: asset }, { data: fieldDefs }] = await Promise.all([
    getAsset(id),
    getFieldDefinitions(user.organizationId, "assets"),
  ]);

  if (!asset) notFound();

  const canEdit = user.role === "admin" || user.role === "manager";

  return (
    <Page>
      <PageHeader
        title={asset.name}
        action={<AssetDetailClient assetId={asset.id} canEdit={canEdit} />}
        badges={
          <>
            {asset.asset_tag && <CodeChip code={asset.asset_tag} />}
            <StatusBadge value={asset.status} />
          </>
        }
      />

      <FactChips>
        {asset.location_id && (
          <FactChip label="Location" href={`/dashboard/locations/${asset.location_id}`}>
            {asset.locations?.name ?? "—"}
          </FactChip>
        )}
        {asset.serial_number && <FactChip label="Serial">{asset.serial_number}</FactChip>}
        {asset.warranty_end && <FactChip label="Warranty until">{day(asset.warranty_end)}</FactChip>}
      </FactChips>


      <Panel title="Details">
        <FieldGrid>
          <Field label="Type">
            <span className="capitalize">{asset.asset_type?.replace(/_/g, " ")}</span>
          </Field>
          <Field label="Serial number">{mono(asset.serial_number)}</Field>
          <Field label="Manufacturer">{asset.manufacturer}</Field>
          <Field label="Model">{asset.model}</Field>
          <Field label="Condition">
            {asset.condition && <StatusBadge value={asset.condition} />}
          </Field>
          <Field label="Criticality">
            {asset.criticality && <StatusBadge value={asset.criticality} />}
          </Field>
          <Field label="Barcode">{mono(asset.barcode)}</Field>
          {asset.tags?.length > 0 && (
            <Field label="Tags">
              <div className="flex flex-wrap gap-1.5">
                {asset.tags.map((tag: string) => (
                  <span
                    key={tag}
                    className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-600"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </Field>
          )}
          <Field label="Description" full>
            {asset.description && <TextBlock>{asset.description}</TextBlock>}
          </Field>
        </FieldGrid>
      </Panel>

      <Panel title="Lifecycle">
        <FieldGrid>
          <Field label="Purchase date">{day(asset.purchase_date)}</Field>
          <Field label="Purchase cost">
            {asset.purchase_cost != null && formatMoney(asset.purchase_cost)}
          </Field>
          <Field label="Install date">{day(asset.install_date)}</Field>
          <Field label="Warranty end">{day(asset.warranty_end)}</Field>
          {asset.notes && (
            <Field label="Notes" full>
              <TextBlock>{asset.notes}</TextBlock>
            </Field>
          )}
        </FieldGrid>
      </Panel>

      <CustomFieldsDisplay
        definitions={fieldDefs ?? []}
        values={(asset.custom_fields as Record<string, unknown>) ?? {}}
      />
    </Page>
  );
}
