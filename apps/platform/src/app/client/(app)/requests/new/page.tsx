import { Notice, PageHeader } from "../../portal-ui";
import { NewRequestForm } from "./new-request-form";
import { clientPrices } from "../client-prices";

export default async function NewRequestPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const error = params.error;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        back={{ href: "/client/requests", label: "Back to requests" }}
        title="New request"
        sub="Tell us what's broken, where it is, and how fast you need us."
      />

      {error && <Notice tone="error">{error}</Notice>}

      {/* Generated per render, on the server. submitClientRequest claims it
          before creating anything, so posting this form twice — the
          double-click the submit button cannot catch until React has
          hydrated — produces one request, not two. */}
      <NewRequestForm submissionKey={crypto.randomUUID()} prices={await clientPrices()} />
    </div>
  );
}
