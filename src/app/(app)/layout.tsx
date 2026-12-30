import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isUserAdmin } from "@/lib/is-user-admin";
import { paymentsReleased } from "@/lib/payments/availability";
import { getPendingInvoiceCount } from "@/features/expenses/actions/invoice-actions";
import { InvoiceUploadProvider } from "@/contexts/invoice-upload-context";
import { GlobalInvoiceDropLayer } from "@/features/expenses/components/invoices/global-invoice-drop-layer";
import { PendingCountProvider } from "@/contexts/pending-count-context";
import { AppShell } from "@/components/shell/app-shell";
import { AdminConsoleShell } from "@/components/admin-console/shell";
import { THEME_COOKIE } from "@/lib/admin-console/theme";
import { adminConsoleEnv } from "@/lib/admin-console/env";
import { getShellData } from "@/lib/admin-console/dashboard-data";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { HelpAgent } from "@/components/shell/help-agent";
import { readMode } from "@/lib/mode";
import { canAccessSettingsUi, sessionCapsAllow } from "@/lib/team/enforce";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  icons: {
    icon: [{ url: "/brand/involoops-favicon.svg", type: "image/svg+xml" }],
    shortcut: "/brand/involoops-favicon.svg",
  },
};

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  const user = session.user;
  console.log(`[app] render uid=${user.id ?? "?"}`);

  const [pendingCount, isAdmin, dict, userRow, mode] = await Promise.all([
    getPendingInvoiceCount(),
    isUserAdmin(user.id),
    getDictionary(),
    db.query.users.findFirst({
      where: eq(users.id, user.id),
      columns: {
        emailVerified: true,
        email: true,
        onboardingCompleted: true,
      },
    }),
    readMode(),
  ]);

  const onboardingCompleted = userRow?.onboardingCompleted ?? false;
  const helpLocale = await getLocale();

  const isEmailVerified = Boolean(userRow?.emailVerified);
  const initials = (user.name ?? user.email ?? "U")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const canManageSettingsNav =
    isAdmin ||
    canAccessSettingsUi(user.actingAsCapabilities, user.originator);
  // /customers needs view_customers and creating one needs manage_customers;
  // without both, New → Customer would land on a 404.
  const canCreateCustomers =
    isAdmin ||
    sessionCapsAllow(
      user.actingAsCapabilities,
      user.originator,
      "view_customers",
      "manage_customers",
    );

  const modeLabels = {
    expense: dict.shell.mode.expense,
    creator: dict.shell.mode.creator,
    admin: dict.shell.mode.admin,
    title: dict.shell.mode.title,
  };

  if (mode === "admin" && isAdmin) {
    // The redesigned staff console. The alert strip wraps every admin page,
    // so it only ever carries live data (`getShellData` never throws).
    const theme = (await cookies()).get(THEME_COOKIE)?.value === "dark" ? "dark" : "light";
    const shell = await getShellData();
    return (
      <AdminConsoleShell
        user={{ name: user.name, email: user.email }}
        initials={initials}
        env={adminConsoleEnv()}
        initialTheme={theme}
        now={shell.now}
        alerts={shell.alerts}
      >
        {children}
      </AdminConsoleShell>
    );
  }

  if (!onboardingCompleted) {
    redirect("/welcome");
  }

  return (
    <PendingCountProvider initialCount={pendingCount}>
      <AppShell
        user={{
          id: user.id,
          name: user.name,
          email: user.email,
          linkedAccounts: user.linkedAccounts,
          originator: user.originator,
          originatorLocked: user.originatorLocked,
        }}
        canManageSettings={canManageSettingsNav}
        isEmailVerified={isEmailVerified}
        userEmail={userRow?.email ?? null}
        initials={initials}
        isAdmin={isAdmin}
        paymentsAvailable={paymentsReleased() || isAdmin}
        canCreateCustomers={canCreateCustomers}
        appMode={mode}
        pendingCount={pendingCount}
        modeSwitcherLabels={modeLabels}
        labels={{
          brand: dict.shell.app.brand,
          groupBusiness: dict.shell.app.groupBusiness,
          groupIncome: dict.shell.app.groupIncome,
          groupTaxes: dict.shell.app.groupTaxes,
          groupMore: dict.shell.app.groupMore,
          home: dict.shell.app.home,
          sendInvoice: dict.shell.app.sendInvoice,
          addExpense: dict.shell.app.addExpense,
          moneyIn: dict.shell.app.moneyIn,
          moneyOut: dict.shell.app.moneyOut,
          vatEstimates: dict.shell.app.vatEstimates,
          projects: dict.shell.app.projects,
          clients: dict.shell.app.clients,
          settings: dict.shell.app.settings,
          tutorials: dict.nav.tutorials,
          groupExpenses: dict.shell.app.groupExpenses,
          invoices: dict.nav.invoices,
          pending: dict.nav.pending,
          duplicates: dict.nav.duplicates,
          vendors: dict.nav.vendors,
          // Reuse the Studio nav strings the creator sidebar already had, so
          // unifying the tree does not invent a second set of translations.
          groupHelp: dict.shell.app.groupHelp,
          newMenu: dict.shell.app.newMenu,
          documents: dict.shell.app.documents,
          collections: dict.shell.creator.nav.collections,
          incomeSummary: dict.shell.app.incomeSummary,
          expensesSummary: dict.shell.app.expensesSummary,
          newMenuItems: dict.shell.app.newMenuItems,
          uniformStructure: dict.shell.creator.nav.uniformStructure,
          hashavshevet: dict.shell.creator.nav.hashavshevet,
          itaIntegration: dict.shell.creator.nav.itaIntegration,
          itaGuide: dict.shell.creator.nav.tutorial,
          faq: dict.shell.app.faq,
          general: dict.shell.app.settings,
          businessDetails: dict.shell.creator.nav.businessDetails,
          template: dict.shell.creator.nav.template,
          apiKeys: dict.shell.creator.nav.apiKeys,
          developers: dict.shell.creator.nav.developers,
          payments: dict.payments.pageTitle,
          paymentLinks: dict.paymentLinks.navLabel,
          products: dict.products.navLabel,
        }}
      >
        <InvoiceUploadProvider key={user.id} userId={user.id}>
          <GlobalInvoiceDropLayer />
          {children}
        </InvoiceUploadProvider>
        <HelpAgent
          locale={helpLocale === "he" ? "he" : "en"}
          agentId={process.env.HELP_AGENT_ID?.trim() || undefined}
          appId={process.env.HELP_AGENT_APP_ID?.trim() || undefined}
        />
      </AppShell>
    </PendingCountProvider>
  );
}
