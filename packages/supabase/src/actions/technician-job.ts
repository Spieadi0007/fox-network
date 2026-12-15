"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServerClient } from "../client/server";

const STEPS = ["accept", "decline", "en_route", "arrive"] as const;
type Step = (typeof STEPS)[number];

const DONE: Record<Step, string> = {
  accept: "Job accepted",
  decline: "Job declined",
  en_route: "On your way",
  arrive: "You're on site",
};

/**
 * A technician moving their job along: accept, decline, set off, arrive.
 * The database function (047) checks the job is theirs and writes the
 * timeline; this only passes the step on and reports back.
 */
export async function technicianJobStep(formData: FormData) {
  const actionId = String(formData.get("action_id") ?? "");
  const step = String(formData.get("step") ?? "") as Step;
  if (!actionId || !STEPS.includes(step)) redirect("/technician");

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any).rpc("technician_job_step", {
    p_action_id: actionId,
    p_step: step,
  });

  if (error) {
    console.error("technicianJobStep failed:", step, error.message);
    redirect(
      `/technician/${actionId}?error=${encodeURIComponent("That didn't go through. Please try again.")}`,
    );
  }

  revalidatePath("/technician");
  if (step === "decline") {
    redirect(`/technician?success=${encodeURIComponent(DONE.decline)}`);
  }
  revalidatePath(`/technician/${actionId}`);
  redirect(`/technician/${actionId}?success=${encodeURIComponent(DONE[step])}`);
}
