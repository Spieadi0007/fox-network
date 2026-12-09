import { ForgotPasswordForm } from "../../forgot-password/reset-forms";

export const metadata = { title: "Reset your password" };

export default function ClientForgotPasswordPage() {
  return <ForgotPasswordForm scope="client" />;
}
