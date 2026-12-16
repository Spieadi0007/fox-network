/**
 * One key per mailbox, for comparing addresses. Gmail ignores dots, so
 * first.last@gmail.com and firstlast@gmail.com are the same person.
 * Keep in step with public.email_key() (migration 052).
 */
export function emailKey(email: string): string {
  const clean = email.trim().toLowerCase();
  const gmail = clean.match(/^([^@]+)@(gmail|googlemail)\.com$/);
  return gmail ? `${gmail[1].replaceAll(".", "")}@gmail.com` : clean;
}
