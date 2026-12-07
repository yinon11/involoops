import { Suspense } from "react";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { isUserAdmin } from "@/lib/is-user-admin";
import { BusinessesView } from "@/components/admin-console/businesses-view";
import { DashboardError } from "@/components/admin-console/dashboard-error";
import { listBusinesses } from "@/lib/admin-console/business-data";

export const metadata = {
  title: "Businesses · Admin",
  robots: { index: false, follow: false },
};

export default async function AdminBusinessesPage() {
  const session = await auth();
  if (!session?.user?.id || !(await isUserAdmin(session.user.id))) {
    notFound();
  }
  const rows = await load();
  if (!rows) return <DashboardError />;
  // `BusinessesView` reads its filters from the URL (useSearchParams).
  return (
    <Suspense>
      <BusinessesView rows={rows} />
    </Suspense>
  );
}

async function load() {
  try {
    return await listBusinesses();
  } catch (err) {
    console.error("[admin-console] businesses query failed", err);
    return null;
  }
}
