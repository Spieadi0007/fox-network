import { PageSkeleton } from "@/components/page-skeleton";

export default function DashboardLoading() {
  return (
    <div className="px-[26px] pb-10 pt-[22px]">
      <PageSkeleton />
    </div>
  );
}
