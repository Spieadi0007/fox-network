import { UpdatePasswordForm } from "../../forgot-password/reset-forms";

export const metadata = { title: "Choose a new password" };

// Reached from the reset email, after /auth/callback has signed the person
// in with the link's code.
export default function ClientUpdatePasswordPage() {
  return <UpdatePasswordForm scope="client" />;
}
