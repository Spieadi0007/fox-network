type SaveResult = { error?: { message?: string; code?: string } | null } | null | undefined;

/**
 * Run a save and say in plain words what went wrong, or null if it worked.
 * Covers both ways a save fails: the database refusing it (returned as
 * `error`) and the request never coming back (thrown).
 */
export async function saveError(save: () => Promise<SaveResult>): Promise<string | null> {
  let result: SaveResult;
  try {
    result = await save();
  } catch {
    // The answer is what got lost, so the save itself may have gone through.
    return "We couldn't confirm the save. Check your connection, and whether it was saved, before trying again.";
  }
  const error = result?.error;
  if (!error) return null;
  // PGRST116: no row came back, because it is gone or not yours to change.
  if (error.code === "PGRST116") return "Not saved. It may have been deleted, or you don't have permission to change it.";
  if (error.code === "42501") return "Not saved. You don't have permission to do this.";
  if (error.code === "22003") return "Not saved. One of the numbers is too large.";
  if (error.code === "23502") return "Not saved. A required field is empty.";
  if (error.code === "23505") return "Not saved. Another record already uses one of these values, such as the code or serial number.";
  if (error.message === "Not authenticated") return "Not saved. You've been signed out: sign in again in another tab, then try again here.";
  return `Not saved. ${error.message || "Something went wrong, please try again."}`;
}
