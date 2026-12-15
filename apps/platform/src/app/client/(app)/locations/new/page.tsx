import { PageHeader } from "../../portal-ui";
import { LocationForm } from "../location-form";

export default function NewClientLocationPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Add a location" back={{ href: "/client/locations", label: "Locations" }} />
      <LocationForm />
    </div>
  );
}
