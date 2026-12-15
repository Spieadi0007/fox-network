type Option = { label: string; value: string };

/**
 * Keep a record's saved value in the list even when the organisation's own
 * options don't include it, so the dropdown shows it instead of a blank.
 */
export function withCurrent(options: Option[], current: string | null | undefined): Option[] {
  if (!current || options.some((o) => o.value === current)) return options;
  const label = current.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  return [{ label, value: current }, ...options];
}

/** The same for lists of records (people, places), where all we have is an id. */
export function withCurrentRecord(options: Option[], current: string | null | undefined, label: string): Option[] {
  if (!current || options.some((o) => o.value === current)) return options;
  return [{ label, value: current }, ...options];
}

/**
 * What a dropdown starts on: the saved value, else the usual default, else the
 * first option when this organisation's list doesn't have that default.
 */
export function startValue(options: Option[], saved: string | null | undefined, usual: string): string {
  if (saved) return saved;
  return options.some((o) => o.value === usual) ? usual : (options[0]?.value ?? "");
}
