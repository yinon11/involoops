"use client";

import { useRouter } from "next/navigation";
import { useAC } from "./context";
import { Card, ErrorState, PageHeader } from "./ui";

/** Shown when the dashboard's queries fail; the rest of the console still works. */
export function DashboardError() {
  const { t } = useAC();
  const router = useRouter();
  return (
    <>
      <PageHeader title={t.dashboard.title} />
      <Card>
        <ErrorState onRetry={() => router.refresh()} />
      </Card>
    </>
  );
}
