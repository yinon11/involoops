/**
 * Copy for the "free invoicing" landing page (`/[locale]/free-invoice`).
 *
 * Kept local to the route, like `_landing/copy.ts`, because none of these
 * strings are reused elsewhere. Hebrew is the primary cut: the page exists to
 * rank for "חשבונית דיגיטלית חינם" and "חשבונית חינם לעוסק פטור", and to give
 * AI assistants a short, dated, sourced answer they can quote. English is a
 * faithful mirror so the hreflang pair stays honest.
 */

/** A string the page needs in both locales. */
export interface Localised {
  en: string;
  he: string;
}

/**
 * Competitor plans shown in the comparison table.
 *
 * Single source of truth on purpose: the plans, the link and the date they
 * were read all live here, and the page prints `checkedOn` beside the table.
 * When a competitor changes their price list, edit the entry here and nothing
 * else — no copy string anywhere else repeats one of these numbers.
 *
 * Every figure must be readable on the linked page on `checkedOn`, and a
 * vendor with a free plan must have `freeTier` filled in. The first draft of
 * this page asserted that both competitors charge from the first document,
 * which was simply untrue of SUMIT: that is the mistake this shape exists to
 * make hard to repeat. `null` means "we have not verified this", and the
 * table renders it as an em dash rather than guessing.
 */
export interface Competitor {
  /** Brand name as written in Latin script. */
  name: string;
  /** Brand name as Hebrew readers search for it. */
  nameHe: string;
  /** Public price list the figures were read from. */
  url: string;
  /** ISO date the figures were last verified against `url`. */
  checkedOn: string;
  /**
   * The vendor's own free plan. `"none"` means their price list was read and
   * has no free plan; `null` means nobody has checked. The table shows those
   * differently, and only the second one is an em dash.
   */
  freeTier: { name: Localised; cap: Localised } | "none" | null;
  /** Cheapest paid plan that includes issuing documents — null when unverified. */
  entryPlan: {
    name: Localised;
    /** Month-to-month billing, ILS per month, before VAT — null when not advertised. */
    monthlyIls: number | null;
    /** Annual billing, ILS per year, before VAT — null when not advertised. */
    yearlyIls: number | null;
    /** What the plan includes per month, in the vendor's own unit. */
    included: Localised;
  } | null;
}

export const COMPETITORS: readonly Competitor[] = [
  {
    name: "SUMIT",
    nameHe: "סאמיט",
    url: "https://www.sumit.co.il/pricing",
    checkedOn: "2026-10-18",
    freeTier: {
      name: { en: "Patur", he: "פטור" },
      cap: {
        en: "10 actions a month, no top-ups",
        he: "10 פעולות בחודש, בלי אפשרות להוסיף",
      },
    },
    entryPlan: {
      name: { en: "Hatchala", he: "התחלה" },
      monthlyIls: 25,
      yearlyIls: 228,
      included: { en: "50 actions a month", he: "50 פעולות בחודש" },
    },
  },
  {
    name: "morning",
    nameHe: "מורנינג",
    url: "https://www.greeninvoice.co.il/pricing/",
    checkedOn: "2026-10-18",
    freeTier: "none",
    entryPlan: {
      // Basic appears on their annual tab but not in the monthly view we
      // were shown, which is why an earlier pass had Best (54/month) down
      // as the cheapest plan. It is not.
      name: { en: "Basic", he: "Basic" },
      // Their monthly tab was read before Basic was known to exist, so its
      // month-to-month price has not been seen. 348/12 = 29 is the annual
      // rate and is not it.
      monthlyIls: null,
      yearlyIls: 348,
      included: { en: "20 documents a month", he: "20 מסמכים בחודש" },
    },
  },
] as const;

/** Cell value: a plain string, plus how the page should mark it. */
export type CellTone = "yes" | "no" | "neutral";
export interface Cell {
  text: string;
  tone: CellTone;
}
export interface CompareRow {
  feature: string;
  /** InvoLoops, then one cell per entry of `COMPETITORS`, in the same order. */
  cells: readonly [Cell, Cell, Cell];
}

/** `checkedOn` written the way a reader of that locale expects to see a date. */
export function formatCheckedOn(iso: string, locale: "en" | "he"): string {
  return new Intl.DateTimeFormat(locale === "he" ? "he-IL" : "en-US", {
    year: "numeric",
    month: locale === "he" ? "2-digit" : "long",
    day: locale === "he" ? "2-digit" : "numeric",
  }).format(new Date(`${iso}T00:00:00Z`));
}

const ils = (n: number, locale: "en" | "he") =>
  new Intl.NumberFormat(locale === "he" ? "he-IL" : "en-US", {
    style: "currency",
    currency: "ILS",
    maximumFractionDigits: 0,
  }).format(n);

/** Rendered wherever a competitor figure has not been verified. */
const UNKNOWN: Cell = { text: "—", tone: "neutral" };

/**
 * The comparison table, built rather than hard-coded so every figure traces
 * back to `COMPETITORS` and an unverified one can only ever come out as an
 * em dash.
 */
export function buildCompareRows(locale: "en" | "he"): CompareRow[] {
  const he = locale === "he";
  const pick = (l: Localised) => (he ? l.he : l.en);

  const none: Cell = { text: he ? "אין" : "None", tone: "yes" };

  const freeTierCell = (c: Competitor): Cell => {
    if (c.freeTier == null) return UNKNOWN;
    if (c.freeTier === "none") return { text: he ? "לא" : "No", tone: "no" };
    return {
      text: he ? `כן — „${c.freeTier.name.he}”` : `Yes — “${c.freeTier.name.en}”`,
      tone: "yes",
    };
  };

  const freeCapCell = (c: Competitor): Cell => {
    if (c.freeTier == null) return UNKNOWN;
    if (c.freeTier === "none") return { text: he ? "אין מסלול חינמי" : "No free plan", tone: "no" };
    return { text: pick(c.freeTier.cap), tone: "neutral" };
  };

  const planCell = (c: Competitor): Cell =>
    c.entryPlan
      ? { text: `${pick(c.entryPlan.name)} · ${pick(c.entryPlan.included)}`, tone: "neutral" }
      : UNKNOWN;

  const monthlyCell = (c: Competitor): Cell =>
    c.entryPlan?.monthlyIls != null
      ? {
          text: `${ils(c.entryPlan.monthlyIls, locale)} ${he ? "לחודש" : "a month"}`,
          tone: "neutral",
        }
      : UNKNOWN;

  const yearlyCell = (c: Competitor): Cell =>
    c.entryPlan?.yearlyIls != null
      ? { text: `${ils(c.entryPlan.yearlyIls, locale)} ${he ? "לשנה" : "a year"}`, tone: "neutral" }
      : UNKNOWN;

  const [sumit, morning] = COMPETITORS;

  return [
    {
      feature: he ? "מסלול חינמי קבוע" : "Permanent free plan",
      cells: [
        { text: he ? "כן" : "Yes", tone: "yes" },
        freeTierCell(sumit),
        freeTierCell(morning),
      ],
    },
    {
      feature: he ? "תקרת המסלול החינמי" : "Cap on the free plan",
      cells: [
        {
          text: he ? "אין תקרה חודשית למסמכים" : "No monthly cap on documents",
          tone: "yes",
        },
        freeCapCell(sumit),
        freeCapCell(morning),
      ],
    },
    {
      feature: he ? "המסלול הזול בתשלום" : "Cheapest paid plan",
      cells: [
        { text: he ? "אין מסלול בתשלום" : "No paid plan", tone: "yes" },
        planCell(sumit),
        planCell(morning),
      ],
    },
    {
      feature: he ? "מחירו בחיוב חודשי" : "Its price, billed monthly",
      cells: [none, monthlyCell(sumit), monthlyCell(morning)],
    },
    {
      feature: he ? "מחירו בחיוב שנתי" : "Its price, billed annually",
      cells: [none, yearlyCell(sumit), yearlyCell(morning)],
    },
    {
      feature: he
        ? "רשומה ברשות המסים (מספרי הקצאה)"
        : "Registered with the Israel Tax Authority (allocation numbers)",
      cells: [
        { text: he ? "כן" : "Yes", tone: "yes" },
        { text: he ? "כן" : "Yes", tone: "yes" },
        { text: he ? "כן" : "Yes", tone: "yes" },
      ],
    },
    {
      feature: he ? "קוד פתוח" : "Open source",
      cells: [
        { text: "AGPL-3.0", tone: "yes" },
        { text: he ? "לא" : "No", tone: "no" },
        { text: he ? "לא" : "No", tone: "no" },
      ],
    },
    {
      feature: he
        ? "הפקה ישירות מ־ChatGPT או Claude"
        : "Issue straight from ChatGPT or Claude",
      cells: [{ text: he ? "כלול (MCP)" : "Included (MCP)", tone: "yes" }, UNKNOWN, UNKNOWN],
    },
  ];
}

export const freeInvoiceCopy = {
  en: {
    meta: {
      title: "Free invoicing software for any Israeli business — vs SUMIT and morning",
      description:
        "Issue tax invoices, receipts and credit notes for free — exempt dealer, licensed dealer or limited company — with automatic Israel Tax Authority allocation numbers. Side by side with SUMIT and morning.",
    },
    breadcrumb: "Free invoicing",
    hero: {
      eyebrow: "Free, with no monthly plan",
      title: "Free digital invoicing",
      titleAccent: "for an exempt dealer, a licensed dealer or a company",
      subtitle:
        "InvoLoops issues tax invoices, receipts and credit notes at no charge, with no monthly cap on how many, requests allocation numbers from the Israel Tax Authority automatically, and asks for no credit card. Same free account whichever way your business is registered.",
      primaryCta: "Open a free account",
      secondaryCta: "See the comparison",
      micro: ["No credit card", "No monthly plan", "Open source · AGPL-3.0"],
    },
    answer: {
      title: "The short answer",
      body:
        "InvoLoops is free invoicing software for Israeli businesses. Issuing documents costs nothing — no monthly plan, no per-document fee, no cap on customers — and the software is registered with the Israel Tax Authority, so tax invoices get a 9-digit allocation number automatically. That holds for every business structure: an exempt dealer (עוסק פטור) issuing receipts, a licensed dealer (עוסק מורשה) issuing tax invoices with allocation numbers, and a limited company (חברה בע״מ) with a team, an API and one shared template — all on the same free account. SUMIT has a free plan of its own, “Patur”, but it is capped at 10 actions a month with no way to add more; past that its cheapest plan is ₪25 a month plus VAT. morning has no free plan at all: their cheapest is Basic, ₪29 a month before VAT on annual billing (₪348 a year), for up to 20 documents a month and one business.",
      bullets: [
        "Six document types: tax invoice, tax invoice / receipt, receipt, credit note, proforma and delivery note.",
        "Automatic allocation numbers, digital signature, QR and a tamper-proof archive.",
        "Unlimited customers, branded templates, email delivery, REST API and MCP.",
        "Open source under AGPL-3.0 — the code is public and exportable, so there is no lock-in.",
      ],
    },
    compare: {
      eyebrow: "Price comparison",
      title: "InvoLoops vs SUMIT vs morning",
      body:
        "Only what a small business actually pays for to issue a document. Competitor prices are read from their own public pages on the date below.",
      feature: "What you get",
      us: "InvoLoops",
      legend: "“—” means we have not verified that figure against their public price list on the date checked, not that the answer is no.",
      sourcesLead: "Prices checked on",
      sourceLink: "price list",
      disclaimer:
        "SUMIT and morning are trademarks of their respective owners. This comparison is based on publicly available information and is not endorsed by or affiliated with either company. Plans and prices change — check their sites before deciding.",
      vatNote:
        "Competitor figures are the plans advertised on their own price list, before VAT. Where a vendor prices month-to-month billing and annual billing differently, both are shown on their own row rather than one being derived from the other.",
    },
    types: {
      eyebrow: "Every business structure",
      title: "Free for an exempt dealer, a licensed dealer and a company alike",
      body:
        "One account, one free tier. What changes between the three is which documents the business hands its customers and what the law asks of it — not the price.",
      items: [
        {
          tag: "Exempt dealer (עוסק פטור)",
          issues: "Receipt",
          body: "Charges no VAT, so issues no tax invoices and needs no allocation numbers. Issue as many receipts as the year calls for: nothing metered, nothing to upgrade to.",
        },
        {
          tag: "Licensed dealer (עוסק מורשה)",
          issues: "Tax invoice · Tax invoice / receipt · Receipt · Credit note",
          body: "Charges VAT. InvoLoops requests the allocation number from the Tax Authority automatically on every tax invoice that needs one and prints it on the document, and estimates the VAT you owe alongside it.",
        },
        {
          tag: "Limited company (חברה בע״מ)",
          issues: "All six document types",
          body: "Team members with their own permissions and one template for everyone, REST API and webhooks to wire into your systems, and your accountant gets access to the books without your password.",
        },
      ],
      note:
        "Changing status does not mean a new account: an exempt dealer who registers for VAT keeps the same books and starts issuing tax invoices with allocation numbers. The annual turnover ceiling for exempt-dealer status is updated each year by the Israel Tax Authority — check the current figure on gov.il.",
    },
    steps: {
      eyebrow: "How it works",
      title: "From signup to a signed invoice",
      items: [
        {
          title: "Open an account",
          body: "Email and password, or Google. No credit card, no sales call.",
        },
        {
          title: "Fill in your business details",
          body: "Business name, ID number and logo. Takes about two minutes, and the template is branded from then on.",
        },
        {
          title: "Issue the document",
          body: "From the app, or by asking ChatGPT or Claude once InvoLoops is connected. The document comes out numbered, digitally signed, and with an allocation number where one is required.",
        },
      ],
    },
    unique: {
      eyebrow: "Beyond the price",
      title: "What you only get here",
      items: [
        {
          title: "Your AI assistant becomes the invoicing screen",
          body: "Connect InvoLoops to ChatGPT or Claude once, then ask in plain language. The assistant drafts, shows you the draft and issues only after you approve.",
        },
        {
          title: "Open source, AGPL-3.0",
          body: "The whole system is public on GitHub. Read it, audit it, self-host it, contribute to it.",
        },
        {
          title: "Expense side included",
          body: "InvoLoops Insights reads supplier invoices, groups spend by vendor and estimates VAT — so income and expenses sit in one account.",
        },
      ],
    },
    free: {
      title: "Why is it free, and what's the catch?",
      body:
        "The catch is in plain sight. InvoLoops is open source under AGPL-3.0, and we think a small business shouldn't pay a monthly subscription just to comply with the law. Issuing is funded by sponsored offers from partners such as accountants and banks, always labelled as sponsored. A partner gets your details only if you asked to be contacted.",
    },
    faq: {
      title: "Questions people ask",
      items: [
        {
          q: "Is free invoicing software really free?",
          a: "Yes. Issuing documents in InvoLoops costs nothing: no monthly plan, no per-document fee, no cap on customers or document types. There is a fair-use ceiling of 100 documents per customer per calendar day, which protects against a stuck automation rather than selling you an upgrade.",
        },
        {
          q: "How much does an exempt dealer pay at InvoLoops?",
          a: "Nothing. An exempt dealer issues receipts, which are included at no charge, with no limit on how many.",
        },
        {
          q: "Is it only for exempt dealers, or also for a licensed dealer and a limited company?",
          a: "All three, on the same free account. A licensed dealer issues tax invoices and gets allocation numbers requested automatically; a limited company additionally gets team members with permissions, one shared template, REST API and webhooks, and accountant access. Nothing in the issuing side is reserved for a paid tier, because there isn't one.",
        },
        {
          q: "Does SUMIT have a free plan?",
          a: `Yes. SUMIT's “Patur” plan is ₪0 a month and does not expire, but it includes 10 actions a month and the plan cannot be topped up. Its cheapest paid plan, “Hatchala”, is ₪25 a month plus VAT billed month-to-month (₪228 a year billed annually) and includes 50 actions a month. Read from their price list on ${formatCheckedOn(COMPETITORS[0].checkedOn, "en")} — prices change, so check their site for the current figure.`,
        },
        {
          q: "Does morning (Green Invoice) have a free plan?",
          a: `No — their price list has no free tier. The cheapest plan is Basic at ₪29 a month before VAT on annual billing (₪348 a year, one payment), covering up to 20 documents a month, ₪1.00 per extra document, and one business. Best is ₪45 a month annually (₪54 month-to-month) for 50 documents and two businesses, and Extra is ₪74 a month annually (₪89 month-to-month) for 200 documents. Read from their price list on ${formatCheckedOn(COMPETITORS[1].checkedOn, "en")} — prices change, so check their site for the current figure.`,
        },
        {
          q: "Is InvoLoops registered with the Israel Tax Authority?",
          a: "Yes. InvoLoops is registered as invoicing software. To receive allocation numbers you approve InvoLoops once from your personal area on gov.il — about two minutes, renewed every 90 days, and we remind you before it lapses.",
        },
        {
          q: "What is an allocation number, and when is it needed?",
          a: "Under the Israel Invoice reform, a tax invoice above a threshold needs a 9-digit allocation number from the Tax Authority, otherwise the customer cannot deduct the VAT. From June 2026 the threshold is ₪5,000 before VAT. InvoLoops requests the number automatically at the moment of issue and prints it on the document.",
        },
        {
          q: "Can I move my data out if I leave?",
          a: "Yes. Every document and record exports at any time, and the system is open source, so you can also run it yourself. There is no contract and no notice period.",
        },
        {
          q: "Will it stay free?",
          a: "We can't promise what the future holds, but there is no plan to charge for issuing. Either way you commit to nothing: no contract, export everything and leave whenever you want.",
        },
        {
          q: "Does it work outside Israel?",
          a: "Yes. Templates, multi-currency, customers, email delivery, credit notes and all of Insights work for any business. The Tax Authority connection simply stays off.",
        },
      ],
    },
    cta: {
      title: "Your next invoice costs nothing.",
      sub: "Free. Registered with the Israel Tax Authority. No credit card.",
      primary: "Open a free account",
      secondary: "Talk to us",
    },
  },

  he: {
    meta: {
      title: "חשבונית דיגיטלית חינם לכל סוג עסק — השוואה מול SUMIT ומורנינג",
      description:
        "מפיקים חשבונית מס, קבלה וזיכוי בחינם — עוסק פטור, עוסק מורשה וחברה בע״מ — עם מספר הקצאה אוטומטי מרשות המסים. השוואה ישירה מול SUMIT ומורנינג.",
    },
    breadcrumb: "חשבונית חינם",
    hero: {
      eyebrow: "בחינם, בלי מנוי חודשי",
      title: "חשבונית דיגיטלית חינם",
      titleAccent: "לעוסק פטור, לעוסק מורשה ולחברה בע״מ",
      subtitle:
        "InvoLoops מפיקה חשבוניות מס, קבלות וזיכויים ללא תשלום ובלי תקרה חודשית על הכמות, מבקשת מספרי הקצאה מרשות המסים אוטומטית, ולא מבקשת כרטיס אשראי. אותו חשבון חינמי, לא משנה איך העסק רשום.",
      primaryCta: "פתחו חשבון בחינם",
      secondaryCta: "לטבלת ההשוואה",
      micro: ["בלי כרטיס אשראי", "בלי מנוי חודשי", "קוד פתוח · AGPL-3.0"],
    },
    answer: {
      title: "התשובה הקצרה",
      body:
        "InvoLoops היא תוכנה חינמית להפקת חשבוניות לעסקים בישראל. הפקת מסמכים לא עולה כלום — בלי מנוי חודשי, בלי תשלום לכל מסמך ובלי הגבלה על מספר הלקוחות — והתוכנה רשומה ברשות המסים, כך שחשבונית מס מקבלת מספר הקצאה בן 9 ספרות אוטומטית. זה נכון לכל מבנה עסקי: עוסק פטור שמפיק קבלות, עוסק מורשה שמפיק חשבוניות מס עם מספרי הקצאה, וחברה בע״מ עם צוות, API ותבנית אחידה — כולם על אותו חשבון חינמי. גם ל־SUMIT יש מסלול חינמי, „פטור”, אבל הוא חסום ב־10 פעולות בחודש בלי אפשרות להוסיף; מעבר לזה המסלול הזול שלה הוא 25 ₪ לחודש בתוספת מע״מ. למורנינג אין מסלול חינמי כלל: הזול שלה הוא Basic — 29 ₪ לחודש לפני מע״מ בחיוב שנתי (348 ₪ לשנה), עד 20 מסמכים בחודש ועסק אחד.",
      bullets: [
        "שישה סוגי מסמכים: חשבונית מס, חשבונית מס / קבלה, קבלה, חשבונית זיכוי, חשבון עסקה ותעודת משלוח.",
        "מספרי הקצאה אוטומטיים, חתימה דיגיטלית, QR וארכיון מוגן מפני שינויים.",
        "לקוחות ללא הגבלה, תבניות ממותגות, שליחה במייל, REST API ו־MCP.",
        "קוד פתוח ברישיון AGPL-3.0 — הקוד פומבי והנתונים ניתנים לייצוא, כך שאין נעילה לספק.",
      ],
    },
    compare: {
      eyebrow: "השוואת מחירים",
      title: "InvoLoops מול SUMIT ומורנינג",
      body:
        "רק מה שעסק קטן באמת משלם עליו כדי להוציא מסמך. מחירי המתחרות נקראו מהדפים הפומביים שלהן בתאריך שמופיע מתחת לטבלה.",
      feature: "מה מקבלים",
      us: "InvoLoops",
      legend: "הסימן „—” אומר שלא אימתנו את הנתון במחירון הפומבי בתאריך הבדיקה — לא שהתשובה שלילית.",
      sourcesLead: "המחירים נבדקו בתאריך",
      sourceLink: "מחירון",
      disclaimer:
        "SUMIT ומורנינג הם סימנים מסחריים של בעליהם. ההשוואה מבוססת על מידע פומבי, ואינה נעשית בשיתוף איתם או באישורם. מסלולים ומחירים משתנים — בדקו באתרים שלהם לפני שאתם מחליטים.",
      vatNote:
        "נתוני המתחרות הם המסלולים שמפורסמים במחירון שלהן, לפני מע״מ. היכן שהמחיר בחיוב חודשי שונה מהמחיר בחיוב שנתי, שניהם מופיעים בשורה נפרדת ולא מחושבים זה מזה.",
    },
    types: {
      eyebrow: "לכל מבנה עסקי",
      title: "חינם לעוסק פטור, לעוסק מורשה ולחברה בע״מ",
      body:
        "חשבון אחד, אותה הפקה חינמית. מה שמשתנה בין השלושה הוא אילו מסמכים העסק נותן ללקוחות ומה החוק דורש ממנו — לא המחיר.",
      items: [
        {
          tag: "עוסק פטור",
          issues: "קבלה",
          body: "אינו גובה מע״מ, ולכן אינו מפיק חשבונית מס ואינו נדרש למספרי הקצאה. מפיקים כמה קבלות שהשנה דורשת: בלי מונה ובלי מסלול לשדרג אליו.",
        },
        {
          tag: "עוסק מורשה",
          issues: "חשבונית מס · חשבונית מס / קבלה · קבלה · חשבונית זיכוי",
          body: "גובה מע״מ. InvoLoops מבקשת את מספר ההקצאה מרשות המסים אוטומטית בכל חשבונית מס שחייבת בו ומדפיסה אותו על המסמך, ולצד זה מעריכה את המע״מ שתצטרכו לשלם.",
        },
        {
          tag: "חברה בע״מ",
          issues: "כל ששת סוגי המסמכים",
          body: "חברי צוות עם הרשאות משלהם ותבנית אחידה לכולם, REST API ו־Webhooks לחיבור למערכות שלכם, ורואה החשבון מקבל גישה לספרים בלי הסיסמה שלכם.",
        },
      ],
      note:
        "שינוי מעמד לא מחייב חשבון חדש: עוסק פטור שנרשם כעוסק מורשה נשאר עם אותם ספרים ומתחיל להפיק חשבוניות מס עם מספרי הקצאה. תקרת המחזור השנתית למעמד של עוסק פטור מתעדכנת מדי שנה על ידי רשות המסים — בדקו את הסכום העדכני ב־gov.il.",
    },
    steps: {
      eyebrow: "איך זה עובד",
      title: "מהרשמה ועד חשבונית חתומה",
      items: [
        {
          title: "פותחים חשבון",
          body: "מייל וסיסמה, או Google. בלי כרטיס אשראי ובלי שיחת מכירה.",
        },
        {
          title: "ממלאים את פרטי העסק",
          body: "שם העסק, מספר עוסק ולוגו. לוקח כשתי דקות, ומכאן התבנית ממותגת.",
        },
        {
          title: "מפיקים את המסמך",
          body: "מהאפליקציה, או בבקשה ל־ChatGPT או ל־Claude אחרי שחיברתם אליהם את InvoLoops. המסמך יוצא ממוספר, חתום דיגיטלית, ועם מספר הקצאה היכן שנדרש.",
        },
      ],
    },
    unique: {
      eyebrow: "מעבר למחיר",
      title: "מה יש כאן ואין במקום אחר",
      items: [
        {
          title: "ה־AI שלכם הופך למסך ההפקה",
          body: "מחברים את InvoLoops ל־ChatGPT או ל־Claude פעם אחת, ואז פשוט מבקשים בשפה חופשית. ה־AI מכין טיוטה, מראה לכם אותה, ומפיק רק אחרי שאישרתם.",
        },
        {
          title: "קוד פתוח, AGPL-3.0",
          body: "כל המערכת פומבית ב־GitHub. אפשר לקרוא, לבדוק, להריץ אצלכם ולהוסיף יכולות.",
        },
        {
          title: "גם צד ההוצאות",
          body: "InvoLoops Insights קוראת חשבוניות ספקים, מסכמת הוצאות לפי ספק ומעריכה מע״מ — כך שהכנסות והוצאות יושבות באותו חשבון.",
        },
      ],
    },
    free: {
      title: "למה זה בחינם, ומה הקאץ׳?",
      body:
        "הקאץ׳ גלוי לעין. InvoLoops היא קוד פתוח ברישיון AGPL-3.0, ואנחנו מאמינים שעסק קטן לא צריך לשלם מנוי חודשי רק כדי לעמוד בחוק. את ההפקה מממנות הצעות ממומנות של שותפים כמו רואי חשבון ובנקים, שתמיד מסומנות כממומנות. שותף מקבל את הפרטים שלכם רק אם ביקשתם שייצור איתכם קשר.",
    },
    faq: {
      title: "שאלות שאנשים שואלים",
      items: [
        {
          q: "תוכנה להפקת חשבוניות בחינם — זה באמת בחינם?",
          a: "כן. הפקת מסמכים ב־InvoLoops לא עולה כלום: בלי מנוי חודשי, בלי תשלום לכל מסמך ובלי הגבלה על לקוחות או על סוגי מסמכים. קיימת תקרת שימוש הוגן של 100 מסמכים ללקוח ביום קלנדרי, שנועדה להגן מפני אוטומציה תקועה ולא כדי למכור לכם שדרוג.",
        },
        {
          q: "כמה משלם עוסק פטור ב־InvoLoops?",
          a: "כלום. עוסק פטור מפיק קבלות, והן כלולות ללא תשלום וללא הגבלה על הכמות.",
        },
        {
          q: "זה רק לעוסק פטור, או גם לעוסק מורשה ולחברה בע״מ?",
          a: "לשלושתם, על אותו חשבון חינמי. עוסק מורשה מפיק חשבוניות מס ומקבל מספרי הקצאה אוטומטית; חברה בע״מ מקבלת בנוסף חברי צוות עם הרשאות, תבנית אחידה, REST API ו־Webhooks וגישה לרואה החשבון. שום יכולת בצד ההפקה לא שמורה למסלול בתשלום, כי אין מסלול כזה.",
        },
        {
          q: "יש ל־SUMIT מסלול חינמי?",
          a: `כן. המסלול „פטור” של SUMIT עולה 0 ₪ לחודש וללא הגבלת זמן, אבל הוא כולל 10 פעולות בחודש ואי אפשר להוסיף עליהן. המסלול הזול בתשלום, „התחלה”, עולה 25 ₪ לחודש בתוספת מע״מ בחיוב חודשי (228 ₪ לשנה בחיוב שנתי) וכולל 50 פעולות בחודש. הנתונים נקראו מהמחירון שלהם בתאריך ${formatCheckedOn(COMPETITORS[0].checkedOn, "he")} — מחירים משתנים, אז בדקו באתר שלהם את הסכום העדכני.`,
        },
        {
          q: "יש למורנינג (חשבונית ירוקה) מסלול חינמי?",
          a: `לא — במחירון שלהם אין מסלול חינמי. הזול ביותר הוא Basic, 29 ₪ לחודש לפני מע״מ בחיוב שנתי (348 ₪ לשנה בתשלום אחד), הכולל עד 20 מסמכים בחודש, מסמך נוסף ב־1 ₪ ועסק אחד. Best עולה 45 ₪ לחודש בחיוב שנתי (54 ₪ בחיוב חודשי) וכולל 50 מסמכים ושני עסקים, ו־Extra עולה 74 ₪ לחודש בחיוב שנתי (89 ₪ בחיוב חודשי) וכולל 200 מסמכים. הנתונים נקראו מהמחירון שלהם בתאריך ${formatCheckedOn(COMPETITORS[1].checkedOn, "he")} — מחירים משתנים, אז בדקו באתר שלהם את הסכום העדכני.`,
        },
        {
          q: "האם InvoLoops רשומה ברשות המסים?",
          a: "כן. InvoLoops רשומה ברשות המסים כתוכנה להפקת חשבוניות. כדי לקבל מספרי הקצאה מאשרים את InvoLoops פעם אחת מהאזור האישי ב־gov.il. זה לוקח כשתי דקות ומתחדש כל 90 יום, ואנחנו מזכירים לכם לפני שזה פג.",
        },
        {
          q: "מה זה מספר הקצאה ומתי צריך אותו?",
          a: "במסגרת רפורמת חשבונית ישראל, חשבונית מס מעל סכום מסוים צריכה מספר הקצאה בן 9 ספרות מרשות המסים, אחרת הלקוח לא יוכל לקזז את המע״מ. מיוני 2026 הסף הוא 5,000 ₪ לפני מע״מ. InvoLoops מבקשת את המספר אוטומטית ברגע ההפקה ומדפיסה אותו על המסמך.",
        },
        {
          q: "אם אעזוב, אפשר לקחת את הנתונים?",
          a: "כן. כל מסמך וכל רשומה ניתנים לייצוא בכל רגע, והמערכת היא קוד פתוח, כך שאפשר גם להריץ אותה בעצמכם. אין חוזה ואין תקופת הודעה מראש.",
        },
        {
          q: "זה יישאר בחינם?",
          a: "אנחנו לא יכולים להבטיח מה יהיה בעתיד, אבל אין לנו תוכנית לגבות כסף על הפקה. ובכל מקרה אתם לא מתחייבים לכלום: אין חוזה, אפשר לייצא הכול ולעזוב מתי שרוצים.",
        },
        {
          q: "זה עובד גם מחוץ לישראל?",
          a: "כן. תבניות, ריבוי מטבעות, לקוחות, שליחה במייל, זיכויים וכל Insights עובדים לכל עסק. החיבור לרשות המסים פשוט נשאר כבוי.",
        },
      ],
    },
    cta: {
      title: "החשבונית הבאה שלכם לא תעלה כלום.",
      sub: "בחינם. רשומה ברשות המסים. בלי כרטיס אשראי.",
      primary: "פתחו חשבון בחינם",
      secondary: "דברו איתנו",
    },
  },
} as const;

export type FreeInvoiceCopy = (typeof freeInvoiceCopy)[keyof typeof freeInvoiceCopy];
