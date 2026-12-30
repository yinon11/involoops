import type { Metadata } from "next";
import Link from "next/link";
import { buildMetadata, localePath } from "@/lib/seo/metadata";
import { getLocale } from "@/lib/i18n/server";
import { legalContactEmail } from "@/lib/legal/contact";

/**
 * How to delete an InvoLoops account, readable without signing in.
 *
 * Google Play asks every app with sign-in for a public web link that explains
 * account deletion, and the phone app's "Delete account" button opens this
 * page. The deletion itself stays in Settings > Security, behind the password
 * check (`requestAccountDeletion` in `src/actions/gdpr-actions.ts`). Keep the
 * steps, the 30-day grace period and the seven-year retention in step with
 * that action and with `src/lib/documents/retention.ts`.
 */
export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({
    path: "/delete-account",
    copy: {
      en: {
        title: "Delete your InvoLoops account",
        description:
          "How to delete your InvoLoops account and data, what is erased, and what Israeli tax law requires us to keep.",
      },
      he: {
        title: "מחיקת חשבון InvoLoops",
        description:
          "איך מוחקים את חשבון InvoLoops ואת הנתונים, מה נמחק, ומה חוק המס בישראל מחייב לשמור.",
      },
    },
  });
}

export default async function DeleteAccountPage() {
  const locale = await getLocale();
  const contact = legalContactEmail();
  const settingsHref = "/settings?tab=security";
  const privacyHref = localePath("/privacy", locale);

  if (locale === "he") {
    return (
      <div dir="rtl">
        <h1 className="text-3xl font-bold text-gray-900">מחיקת חשבון InvoLoops</h1>
        <p>
          InvoLoops היא שירות של <strong>TTP GO LTD</strong>. אפשר למחוק את
          החשבון בכל עת, מהאתר או מהאפליקציה.
        </p>

        <h2>איך מוחקים</h2>
        <ol>
          <li>
            היכנסו לחשבון ב־
            <Link href={settingsHref} className="underline">
              involoops.com
            </Link>{" "}
            (מהטלפון או מהמחשב).
          </li>
          <li>
            עברו אל <strong>הגדרות ← אבטחה ← אזור מסוכן</strong>.
          </li>
          <li>
            לחצו <strong>בקש מחיקת חשבון</strong>, הזינו את הסיסמה והקלידו{" "}
            <code>DELETE</code> לאישור.
          </li>
        </ol>
        <p>
          אין לכם גישה לחשבון? כתבו לנו מכתובת האימייל של החשבון אל{" "}
          <a href={`mailto:${contact}`}>{contact}</a> ונטפל בבקשה תוך 30 יום.
        </p>

        <h2>מה קורה אחרי הבקשה</h2>
        <ul>
          <li>
            יש 30 יום לחזור בכם. בזמן הזה אפשר להיכנס ולבטל את הבקשה.
          </li>
          <li>
            בתום 30 הימים נמחקים הפרופיל, האימייל ופרטי ההתחברות, חשבוניות
            הספקים והקבצים שהעליתם, המנוי, מפתחות ה־API והתבניות.
          </li>
        </ul>

        <h2>מה נשמר, ולכמה זמן</h2>
        <p>
          הוראות ניהול פנקסי חשבונות מחייבות לשמור מסמכים שהעסק הפיק (חשבוניות,
          קבלות ומספרי הקצאה) שבע שנים מסוף שנת המס שלהם. המסמכים האלה נשמרים
          בלי פרטים שמזהים אתכם, ונמחקים כשתקופת השמירה מסתיימת. יומני שרת
          נשמרים עד 12 חודשים.
        </p>
        <p>
          הפרטים המלאים ב
          <Link href={privacyHref} className="underline">
            מדיניות הפרטיות
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <>
      <h1 className="text-3xl font-bold text-gray-900">
        Delete your InvoLoops account
      </h1>
      <p>
        InvoLoops is a service of <strong>TTP GO LTD</strong>. You can delete
        your account at any time, from the website or from the phone app.
      </p>

      <h2>How to delete it</h2>
      <ol>
        <li>
          Sign in at{" "}
          <Link href={settingsHref} className="underline">
            involoops.com
          </Link>{" "}
          (on your phone or computer).
        </li>
        <li>
          Go to <strong>Settings → Security → Danger zone</strong>.
        </li>
        <li>
          Tap <strong>Request account deletion</strong>, enter your password,
          and type <code>DELETE</code> to confirm.
        </li>
      </ol>
      <p>
        Can&rsquo;t sign in? Email us from the account&rsquo;s address at{" "}
        <a href={`mailto:${contact}`}>{contact}</a> and we will handle it
        within 30 days.
      </p>

      <h2>What happens next</h2>
      <ul>
        <li>
          You have 30 days to change your mind. Until then you can sign in and
          cancel the request.
        </li>
        <li>
          After 30 days we erase your profile, email and sign-in details, your
          supplier invoices and uploaded files, your subscription, API keys
          and templates.
        </li>
      </ul>

      <h2>What we keep, and for how long</h2>
      <p>
        Israeli bookkeeping rules require the documents your business issued
        (invoices, receipts and allocation numbers) to be kept for seven years
        from the end of their tax year. We keep those without the details that
        identify you, and erase them when that period ends. Server logs are
        kept for up to 12 months.
      </p>
      <p>
        Full details are in the{" "}
        <Link href={privacyHref} className="underline">
          Privacy Policy
        </Link>
        .
      </p>
    </>
  );
}
