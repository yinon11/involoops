import { Suspense } from "react";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { isUserAdmin } from "@/lib/is-user-admin";
import { BusinessDetail } from "@/components/admin-console/business-detail";
import { DashboardError } from "@/components/admin-console/dashboard-error";
import { BUSINESS_TABS, type BusinessTab } from "@/lib/admin-console/business-tabs";
import { getBusinessDetail } from "@/lib/admin-console/business-data";

export const metadata = {
  title: "Business · Admin",
  robots: { index: false, follow: false },
};

export default async function AdminBusinessPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id || !(await isUserAdmin(session.user.id))) {
    notFound();
  }
  const [{ id }, { tab: rawTab }] = await Promise.all([params, searchParams]);
  const result = await load(id);
  if (result === "error") return <DashboardError />;
  if (!result) notFound();
  const tab: BusinessTab = (BUSINESS_TABS as readonly string[]).includes(rawTab ?? "") ? (rawTab as BusinessTab) : "overview";

  return (
    <Suspense>
      <BusinessDetail tab={tab} data={result} />
    </Suspense>
  );
}

async function load(id: string) {
  try {
    return await getBusinessDetail(id);
  } catch (err) {
    console.error("[admin-console] business detail query failed", err);
    return "error" as const;
  }
}
