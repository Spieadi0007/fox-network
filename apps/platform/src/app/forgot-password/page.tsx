import { ForgotPasswordForm } from "./reset-forms";

export const metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm scope="staff" />;
}
