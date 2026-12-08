import { getAuthUser } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import { getLocation } from "@fox/supabase/actions/locations";
import { getProjectsByLocation } from "@fox/supabase/actions/projects";
import { getAssetsByLocation } from "@fox/supabase/actions/assets";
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
  RecordLink,
  EmptyRow,
  miniTable,
} from "@/components/record";
import { LocationDetailClient } from "./location-detail-client";

export default async function LocationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getAuthUser();
  if (!user || !user.organizationId) redirect("/signin");

  const { id } = await params;
  const [{ data: location }, { data: projects }, { data: assets }, { data: fieldDefs }] =
    await Promise.all([
      getLocation(id),
      getProjectsByLocation(id),
      getAssetsByLocation(id),
      getFieldDefinitions(user.organizationId, "locations"),
    ]);

  if (!location) notFound();

  const canEdit = user.role === "admin" || user.role === "manager";

  const cityLine = [location.zip_code, location.city].filter(Boolean).join(" ");
  const address = [
    location.address,
    [cityLine, location.state].filter(Boolean).join(", "),
    location.country && location.country !== "US" ? location.country : null,
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <Page>
      <PageHeader
        title={location.name}
        action={<LocationDetailClient locationId={location.id} canEdit={canEdit} />}
        badges={
          <>
            {location.code && <CodeChip code={location.code} />}
            <StatusBadge value={location.status} />
          </>
        }
      />

      <FactChips>
        {location.client && <FactChip label="Client">{location.client}</FactChip>}
        {location.city && <FactChip label="City">{location.city}</FactChip>}
        <FactChip label="Projects">{projects?.length ?? 0}</FactChip>
        <FactChip label="Assets">{assets?.length ?? 0}</FactChip>
      </FactChips>


      <Panel title="Details">
        <FieldGrid>
          <Field label="Client">{location.client}</Field>
          <Field label="Location type">
            <span className="capitalize">{location.location_type?.replace(/_/g, " ")}</span>
          </Field>
          <Field label="Criticality">
            {location.criticality && <StatusBadge value={location.criticality} />}
          </Field>
          <Field label="Region">{location.region}</Field>
          <Field label="Address" full>
            {address && <TextBlock>{address}</TextBlock>}
          </Field>
          <Field label="Timezone">{location.timezone}</Field>
          {location.tags?.length > 0 && (
            <Field label="Tags">
              <div className="flex flex-wrap gap-1.5">
                {location.tags.map((tag: string) => (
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
        </FieldGrid>
      </Panel>

      <Panel title="Site contact & access">
        <FieldGrid>
          <Field label="Contact">{location.contact_name}</Field>
          <Field label="Phone">
            {location.contact_phone && (
              <a href={`tel:${location.contact_phone}`} className="hover:underline">
                {location.contact_phone}
              </a>
            )}
          </Field>
          <Field label="Email">
            {location.contact_email && (
              <a href={`mailto:${location.contact_email}`} className="hover:underline">
                {location.contact_email}
              </a>
            )}
          </Field>
          <Field label="Access instructions" full>
            {location.access_instructions && <TextBlock>{location.access_instructions}</TextBlock>}
          </Field>
          {location.notes && (
            <Field label="Notes" full>
              <TextBlock>{location.notes}</TextBlock>
            </Field>
          )}
        </FieldGrid>
      </Panel>

      <CustomFieldsDisplay
        definitions={fieldDefs ?? []}
        values={(location.custom_fields as Record<string, unknown>) ?? {}}
      />

      <Panel title={`Projects · ${projects?.length ?? 0}`} flush>
        {projects && projects.length > 0 ? (
          <div className="overflow-x-auto">
            <table className={miniTable.table}>
              <thead>
                <tr className={miniTable.headRow}>
                  <th className={miniTable.th}>ID</th>
                  <th className={miniTable.th}>Name</th>
                  <th className={miniTable.th}>Type</th>
                  <th className={miniTable.th}>Status</th>
                  <th className={miniTable.th}>Priority</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p: Record<string, string>) => (
                  <tr key={p.id} className={miniTable.row}>
                    <td className={miniTable.code}>{p.code ?? "—"}</td>
                    <td className={miniTable.td}>
                      <RecordLink href={`/dashboard/projects/${p.id}`}>{p.name}</RecordLink>
                    </td>
                    <td className={`${miniTable.td} capitalize`}>
                      {p.project_type?.replace(/_/g, " ")}
                    </td>
                    <td className={miniTable.td}>
                      <StatusBadge value={p.status} />
                    </td>
                    <td className={miniTable.td}>
                      <StatusBadge value={p.priority} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyRow>No projects at this location yet.</EmptyRow>
        )}
      </Panel>

      <Panel title={`Assets · ${assets?.length ?? 0}`} flush>
        {assets && assets.length > 0 ? (
          <div className="overflow-x-auto">
            <table className={miniTable.table}>
              <thead>
                <tr className={miniTable.headRow}>
                  <th className={miniTable.th}>Name</th>
                  <th className={miniTable.th}>Type</th>
                  <th className={miniTable.th}>Serial</th>
                  <th className={miniTable.th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {assets.map((a: Record<string, string>) => (
                  <tr key={a.id} className={miniTable.row}>
                    <td className={miniTable.td}>
                      <RecordLink href={`/dashboard/assets/${a.id}`}>{a.name}</RecordLink>
                    </td>
                    <td className={`${miniTable.td} capitalize`}>
                      {a.asset_type?.replace(/_/g, " ")}
                    </td>
                    <td className={miniTable.code}>{a.serial_number ?? "—"}</td>
                    <td className={miniTable.td}>
                      <StatusBadge value={a.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyRow>No assets at this location yet.</EmptyRow>
        )}
      </Panel>
    </Page>
  );
}
