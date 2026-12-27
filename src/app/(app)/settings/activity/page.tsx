import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { ActivityList } from "@/features/activity/activity-list";
import { getActivity } from "@/features/activity/queries";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Activity Log" };

export default async function ActivityPage() {
  await requireAdmin();
  return (
    <>
      <PageTitle title="Activity Log" back="/settings">
        শেষ ৩০০টা ঘটনা। এগুলো app থেকে বদলানো বা মোছা যায় না।
      </PageTitle>
      <ActivityList items={await getActivity(300)} />
    </>
  );
}
