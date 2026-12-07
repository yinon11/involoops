import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { isUserAdmin } from "@/lib/is-user-admin";
import { DashboardView } from "@/components/admin-console/dashboard-view";
import { DashboardError } from "@/components/admin-console/dashboard-error";
import { getAttention, getDashboard, getHealth, getUsage } from "@/lib/admin-console/dashboard-data";

export const metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

export default async function AdminDashboardPage() {
  const session = await auth();
  if (!session?.user?.id || !(await isUserAdmin(session.user.id))) {
    notFound();
  }

  const data = await load();
  if (!data) return <DashboardError />;
  const [dashboard, attention, health, usage] = data;
  return (
    <DashboardView
      kpis={dashboard.kpis}
      daily={dashboard.daily}
      attention={attention}
      health={health}
      aiSplit={dashboard.aiSplit}
      usage={usage}
    />
  );
}

async function load() {
  const now = new Date();
  try {
    return await Promise.all([getDashboard(now), getAttention(), getHealth(now), getUsage()]);
  } catch (err) {
    console.error("[admin-console] dashboard query failed", err);
    return null;
  }
}
