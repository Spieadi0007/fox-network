/** Asset statuses as a client reads them. Shared by the list (server) and the form (client). */
export const STATUS_OPTIONS = [
  { value: "deployed", label: "In service" },
  { value: "in_maintenance", label: "Under maintenance" },
  { value: "available", label: "In stock" },
  { value: "retired", label: "Retired" },
];

export const ASSET_STATUS_LABEL: Record<string, string> = Object.fromEntries(
  STATUS_OPTIONS.map((s) => [s.value, s.label]),
);
