import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDictionary } from "@/lib/i18n/server";
import { canUsePayments } from "@/lib/payments/availability";
import { PaymentsComingSoon } from "@/components/settings/payments/payments-coming-soon";

/** Payments are not released yet: everyone but admins sees "coming soon". */
export default async function PaymentsReleaseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (await canUsePayments(session.user.id)) return <>{children}</>;
  return <PaymentsComingSoon dict={await getDictionary()} />;
}
