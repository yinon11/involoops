/**
 * Hand-localised copy for the merged home page (Studio + Insights).
 *
 * Kept next to the page rather than in the shared dictionary because only the
 * landing page reads it. Both locales must keep the same shape: the page and
 * the mockups index into `landingCopy[locale]` without per-locale branching.
 *
 * ITA claims live under `meta`, `ita`, in `hero.subtitle`, in `finalCta.sub`
 * and in the third FAQ item of each locale. The ITA registers invoicing
 * software; it does not approve or endorse it, so say "registered", never
 * "approved". Re-check all of them if the status ever needs other wording.
 */
export const landingCopy = {
  en: {
    meta: {
      title: "Free Invoicing Software for Israel, with Your Own AI | InvoLoops",
      description:
        "Issue tax invoices, receipts and credit notes in one sentence from your own AI. Free invoicing software, registered with the Israel Tax Authority, with automatic allocation numbers.",
      ogAlt: "InvoLoops: issue invoices effortlessly with your own personal AI",
      ogEyebrow: "InvoLoops",
      ogTitle: "Issue invoices effortlessly with your own personal AI",
      ogSub: "Registered with the Israel Tax Authority · Free · Connect in 3 clicks",
      appStudio: "Free invoicing software for Israeli businesses: tax invoices, receipts, credit notes, proformas and delivery notes with automatic ITA allocation numbers.",
      appInsights: "AI expense insights: reads supplier invoices, shows spend per vendor, profit and a VAT estimate, with instant search and ZIP download.",
    },
    ita: {
      badge: "Registered with the Israel Tax Authority",
      proof: "Registered with the Israel Tax Authority",
    },
    nav: {
      demo: "How it works",
      studio: "Invoicing",
      insights: "Insights",
      ai: "AI & MCP",
      pricing: "Pricing",
      faq: "FAQ",
      license: "License",
      login: "Log in",
      cta: "Join free",
    },
    hero: {
      titleLead: "Issue invoices effortlessly",
      titleAccent: "with your own personal AI",
      subtitle:
        "Connect your AI to InvoLoops in 3 clicks and turn it into invoicing software. Free. And fully compliant with Israel Tax Authority requirements.",
      primaryCta: "Create a free account",
      secondaryCta: "See how it works",
      micro: ["No credit card", "No monthly subscription", "Open source"],
      worksWith: "Works with",
    },
    heroMockup: {
      appName: "Your AI",
      prompt: "Issue an invoice to Israel Israeli. ₪15,000. For: software development services.",
      drafting: "Preparing a draft…",
      free: "Free",
      invoice: {
        business: "Your Business Ltd.",
        docTitle: "Tax Invoice",
        number: "2026-TI-000144",
        to: "Bill to",
        customer: "Israel Israeli",
        line: "Software development services",
        subtotal: "Subtotal",
        vat: "VAT 18%",
        total: "Total",
        subtotalValue: "₪15,000.00",
        vatValue: "₪2,700.00",
        totalValue: "₪17,700.00",
        allocation: "Allocation no.",
        allocationValue: "Received from ITA",
        signed: "Digitally signed",
      },
    },
    demo: {
      eyebrow: "See how it works",
      title: "A few seconds. From prompt to invoice.",
      body: "Connect InvoLoops to ChatGPT or Claude once. From then on, issue an invoice whenever you need one.",
      play: "Play",
      close: "Close",
      chooseAi: "Show the video for",
      videos: [
        { key: "connect", label: "One time", title: "Connect once" },
        { key: "issue", label: "Whenever you need", title: "Issue whenever you need" },
      ],
      // The first is the default. Each one's videos follow `videos` above.
      assistants: [
        {
          id: "chatgpt",
          name: "ChatGPT",
          duration: "1:17",
          videos: [
            { body: "Add InvoLoops as a plugin in ChatGPT and approve access.", duration: "0:37" },
            { body: "Tell ChatGPT what you need, and the invoice goes out.", duration: "0:41" },
          ],
        },
        {
          id: "claude",
          name: "Claude",
          duration: "1:02",
          videos: [
            { body: "Add InvoLoops as a connector in Claude and approve access.", duration: "0:32" },
            { body: "Tell Claude what you need, and the invoice goes out.", duration: "0:30" },
          ],
        },
      ],
    },
    proof: [
      "Automatic allocation numbers",
      "Digital signature + QR",
      "Tamper-proof archive",
      "Open source · AGPL-3.0",
    ],
    loop: {
      title: "Two sides of your business. One loop.",
      subtitle:
        "Most tools see only half: what you sell, or what you buy. InvoLoops sees both, so it can tell you what you really earned.",
      items: [
        {
          tag: "Money in",
          product: "Studio",
          body: "Issue and send legal documents to your customers. Track who still owes you.",
        },
        {
          tag: "Money out",
          product: "Insights",
          body: "Supplier invoices arrive by email or upload, and AI reads them for you.",
        },
        {
          tag: "Profit",
          product: "Both",
          body: "What's left in your pocket, month by month, without waiting for your accountant.",
        },
      ],
    },
    studio: {
      eyebrow: "InvoLoops Studio · 100% free",
      title: "Every document an Israeli business needs. For ₪0.",
      body: "Not a trial, not a paid tier, not \"5 invoices a month\". Every document type, unlimited customers, no subscription.",
      docTypesLabel: "Document types",
      docTypes: [
        "Tax invoice",
        "Tax invoice / receipt",
        "Receipt",
        "Credit invoice",
        "Proforma invoice",
        "Delivery note",
      ],
      features: [
        {
          title: "Allocation number, automatically",
          body: "Above the Israel Invoice threshold, the number is requested from the Tax Authority the moment you issue and printed on the document. Your customer can claim the VAT, and you never open a government portal.",
        },
        {
          title: "Reverse charge, done right",
          body: "Your buyer signs a digital consent to carry the VAT, and the invoice goes out at 0% with a special allocation number. A flow most invoicing tools simply don't support.",
        },
        {
          title: "Credit, never delete",
          body: "An issued document is signed and locked. Made a mistake? Issue a linked credit invoice in one click, with the full audit trail the law expects.",
        },
        {
          title: "Your brand, your language",
          body: "Logo, accent colour and template. Hebrew or English per customer, and ₪, $, € or any other currency.",
        },
        {
          title: "Email delivery & collections",
          body: "Send the signed PDF straight to your customer. The \"Who owes you\" view shows what's still unpaid, and one click marks it paid.",
        },
        {
          title: "Signed, archived, verifiable",
          body: "Every document is digitally signed, carries a QR verification code, and is kept in a tamper-protected archive with a full audit log.",
        },
      ],
      mockup: {
        windowTitle: "New document",
        typeLabel: "Document type",
        type: "Tax invoice",
        customerLabel: "Customer",
        customer: "Cohen Design Studio Ltd.",
        lineLabel: "Item",
        line: "Design consulting · September 2026",
        qty: "1",
        price: "₪3,500.00",
        issue: "Issue & send",
        previewBusiness: "Your Business Ltd.",
        previewDocTitle: "Tax Invoice",
        previewNumber: "2026-TI-000143",
        previewTo: "Bill to",
        subtotal: "Subtotal",
        vat: "VAT 18%",
        total: "Total",
        subtotalValue: "₪3,500.00",
        vatValue: "₪630.00",
        totalValue: "₪4,130.00",
        allocation: "Allocation no.",
        allocationValue: "Received from ITA",
        signed: "Digitally signed",
      },
    },
    insights: {
      eyebrow: "InvoLoops Insights",
      title: "The insights no invoice generator gives you.",
      body: "Forward supplier invoices by email, drop a PDF or snap a photo of a receipt. AI pulls out the vendor, date, amount and VAT, and you get a live picture of your business.",
      highlights: [
        {
          key: "vendors",
          title: "How much you paid each vendor",
          body: "Vendors ranked by spend, monthly trend, and period-over-period comparison. You'll spot the subscription you forgot to cancel within a minute.",
        },
        {
          key: "search",
          title: "Search and download in a second",
          body: "Type \"insurance\" and get every insurance invoice of the year. Filter by vendor, date or amount, then download them all as one ZIP, or as Excel for your accountant.",
        },
        {
          key: "profit",
          title: "Real profit, not a gut feeling",
          body: "Income next to expenses, month over month, plus a VAT estimate, all from the same records.",
        },
      ],
      more: [
        {
          title: "Email intake",
          body: "A personal forwarding address. Send supplier invoices to it and you're done.",
        },
        {
          title: "Duplicate catcher",
          body: "Same invoice arrived twice? You'll know before you pay it twice.",
        },
        {
          title: "Nothing counts until you approve",
          body: "Every extracted field shows a confidence score. Nothing reaches your reports until you've checked it.",
        },
        {
          title: "Your accountant, inside",
          body: "Invite them with their own login and permissions. Export the Uniform Structure (מבנה אחיד) and PCN874 files.",
        },
        {
          title: "Multi-currency",
          body: "Each invoice keeps its original currency. The dashboard shows totals in the currency you choose.",
        },
      ],
      vendorMockup: {
        title: "Spend by vendor",
        period: "Last 12 months",
        rows: [
          { name: "CloudDirect Hosting", value: "₪18,420", pct: 100 },
          { name: "Office Plus", value: "₪9,860", pct: 54 },
          { name: "Galil Printing", value: "₪7,240", pct: 39 },
          { name: "Mobile & Internet", value: "₪4,980", pct: 27 },
          { name: "Design Tools Pro", value: "₪2,310", pct: 13 },
        ],
        alert: "Design Tools Pro: +38% vs last quarter",
      },
      searchMockup: {
        query: "insurance",
        results: "4 invoices · ₪12,640",
        rows: [
          { vendor: "Magen Business Insurance", date: "2026-09-02", amount: "₪3,160" },
          { vendor: "Magen Business Insurance", date: "2026-06-01", amount: "₪3,160" },
          { vendor: "Magen Business Insurance", date: "2026-03-03", amount: "₪3,160" },
          { vendor: "Magen Business Insurance", date: "2026-01-04", amount: "₪3,160" },
        ],
        zip: "Download ZIP",
        excel: "Excel",
      },
      profitMockup: {
        income: "Income",
        expenses: "Expenses",
        profit: "Profit",
        incomeValue: "₪48,250",
        expensesValue: "₪19,730",
        profitValue: "₪28,520",
        months: ["Apr", "May", "Jun", "Jul", "Aug", "Sep"],
      },
    },
    ai: {
      eyebrow: "3 clicks",
      title: "Here's how you connect your AI.",
      steps: [
        {
          title: "Add the connector",
          body: "One address:",
          code: "involoops.com/api/mcp",
        },
        {
          title: "Sign in once",
          body: "A secure OAuth approval against your account. No passwords or keys to copy.",
        },
        {
          title: "Just ask",
          body: "Claude prepares a draft, shows it to you, and issues only after you confirm.",
        },
      ],
      askAlso: "You can ask questions too:",
      questions: [
        "How much did I pay suppliers last quarter?",
        "Who hasn't paid me yet?",
        "Which vendor grew the most this year?",
      ],
      devCta: "Developers: full REST API, webhooks and OpenAPI",
      chat: {
        appName: "Claude",
        user1:
          "Issue a tax invoice to Cohen Design Studio for ₪3,500 + VAT, design consulting for September, and email it to them.",
        assistant1: "Here's the draft:",
        draftType: "Tax invoice · Cohen Design Studio Ltd.",
        draftLine: "Design consulting · September 2026",
        draftTotal: "Total incl. 18% VAT",
        draftTotalValue: "₪4,130.00",
        confirm: "Issue and send?",
        user2: "Yes",
        doneTitle: "Issued",
        doneNumber: "2026-TI-000143",
        doneAllocation: "Allocation number received",
        doneSent: "Sent to office@cohen-design.co.il",
        tools: ["create_outbound_invoice_draft", "issue_outbound_invoice", "send_outbound_invoice"],
      },
    },
    audience: {
      title: "Built for the way Israeli businesses work",
      items: [
        {
          tag: "Osek Patur",
          body: "Receipts and documents without paying for software. Income and expenses in one place.",
        },
        {
          tag: "Osek Murshe",
          body: "Tax invoices with allocation numbers, a VAT estimate, and a clear view of your spend.",
        },
        {
          tag: "Companies (Ltd.)",
          body: "Team members with permissions, one consistent template, API and webhooks for your systems.",
        },
        {
          tag: "Accountants",
          body: "Access to a client's books without their password, Uniform Structure export, and every invoice in one place.",
        },
      ],
    },
    pricing: {
      title: "What does it cost? Most likely nothing.",
      subtitle: "Issuing invoices is always free. The only optional cost is AI reading the invoices you receive.",
      explainer: {
        title: "When do you pay anything?",
        items: [
          {
            tag: "Issuing invoices",
            body: "Free. No Claude key, no fee, ever.",
          },
          {
            tag: "Reading invoices you receive",
            body: "You upload a supplier invoice and Claude reads it for you: supplier name, amount, VAT and more. That reading needs a Claude API key: your own, or ours on the free tier.",
          },
          {
            tag: "Prefer no key at all?",
            body: "Keep issuing for free. You'll see your issued invoices, but income and profit are calculated only once received invoices have been read.",
          },
        ],
      },
      studio: {
        tag: "Studio · Invoicing",
        price: "₪0",
        bullets: [
          "All 6 document types",
          "ITA allocation numbers",
          "Unlimited customers",
          "Branded templates + email delivery",
          "MCP and REST API",
        ],
        cta: "Start issuing",
      },
      byok: {
        tag: "Insights · your Claude key",
        price: "₪0",
        note: "You pay Anthropic directly, typically a few cents per received invoice.",
        notNeeded: "Only for scanning invoices you receive. Never needed to issue.",
        bullets: [
          "Every Insights feature",
          "Your key is encrypted at rest",
          "Remove it anytime",
        ],
        cta: "Connect your key",
      },
      ourKey: {
        tag: "Insights · our free tier",
        price: "₪0",
        note: "No Claude key? Use ours, free, for up to 10 received invoices a month.",
        notNeeded: "Only for scanning invoices you receive. Never needed to issue.",
        bullets: [
          "Zero setup",
          "10 received invoices a month",
          "Switch to your own key anytime",
        ],
        cta: "Use our key",
      },
      footnote: "PDFs that already contain text are read without any AI key. Issuing invoices never uses AI, so it never costs anything.",
      limits: {
        title: "Room to grow, built on trust",
        body: "To keep everyone's books safe from stolen passwords and runaway scripts, a new account starts with a daily allowance that grows as it builds a track record. Most businesses never come near it, and high volume is one email away.",
        headers: ["Level", "When", "Documents a day", "Price"],
        price: "Free",
        rows: [
          ["New", "First 7 days of your account", "10"],
          ["Established", "After the first 7 days, automatically", "30"],
          ["Trusted", "On request, for a business with a steady track record", "100"],
          ["Verified", "On request, for a business connected to the Tax Authority", "300"],
          ["High volume", "On request: tell us about your business and expected volume", "1,000"],
        ],
        cta: "Ask for a higher limit",
      },
      recommended: "Start here",
    },
    trust: {
      title: "Why is it free? (And what's the catch?)",
      body: "The catch is in plain sight. InvoLoops is open source under AGPL-3.0: anyone can see how it works, and add features to our repository on GitHub. We believe a small business shouldn't need a monthly subscription just to comply with the law. Invoicing is paid for by sponsored offers from partners such as accountants and banks, always marked as sponsored. A partner gets your details only if you ask them to contact you.",
      items: [
        {
          title: "Your data is yours",
          body: "Every record is scoped to your account, and you can export everything anytime.",
        },
        {
          title: "No black box",
          body: "Everything that happens to your books runs in code anyone can audit.",
        },
        {
          title: "Built for Israeli law",
          body: "Gapless numbering, digital signatures, a locked archive and allocation numbers, by design rather than as an afterthought.",
        },
      ],
      github: "View the code on GitHub",
    },
    faq: {
      title: "Questions people ask",
      allQuestions: "See all questions and answers",
      items: [
        {
          q: "Is it really free?",
          a: "Yes. We don't charge for anything. Issuing documents in Studio is free, with no key. Reading invoices you receive uses AI: add your own Claude key, or use ours on the free tier for up to 10 received invoices a month.",
        },
        {
          q: "When do I need a Claude API key?",
          a: "Only for scanning invoices you receive, never for issuing. You upload a supplier invoice, we use Claude to read it and show you the extracted numbers (total, VAT, supplier name and more). That needs a Claude API key: add your own and pay Anthropic directly, or use ours on the free tier for up to 10 received invoices a month. If you want neither, you can keep issuing invoices for free. You'll just see what you issued, because income and profit can only be calculated once received invoices are read.",
        },
        {
          q: "Will it stay free?",
          a: "Honestly, we can't promise what the future holds, but right now we have no plans to charge for it. And whatever happens, you're never locked in: there's no contract and no commitment, you can export all your data, and you're free to leave anytime.",
        },
        {
          q: "Is InvoLoops registered with the Israel Tax Authority?",
          a: "Yes. InvoLoops is registered with the ITA as invoicing software. To receive allocation numbers you authorize InvoLoops once from your personal area on gov.il. It takes about two minutes and is renewed every 90 days, and we remind you before it expires.",
        },
        {
          q: "What is an allocation number, and when do I need one?",
          a: "Under the Israel Invoice (חשבונית ישראל) reform, a tax invoice above a threshold needs a 9-digit allocation number from the Tax Authority, or your customer cannot deduct the VAT on it. Since June 2026 the threshold is ₪5,000 before VAT. InvoLoops requests the number automatically when you issue and prints it on the document.",
        },
        {
          q: "Tax invoice, tax invoice / receipt, or receipt: which one do I issue?",
          a: "A tax invoice when you charge VAT and haven't been paid yet. A tax invoice / receipt when you charge VAT and are paid at the same time. A receipt when you receive a payment, for example against a tax invoice you already issued, or as an Osek Patur.",
        },
        {
          q: "What is a proforma invoice (חשבון עסקה)?",
          a: "A request for payment that isn't a tax document. You send it before you're paid, and issue the tax invoice once the payment arrives. InvoLoops issues proformas, and delivery notes, alongside its tax documents.",
        },
        {
          q: "I made a mistake on an issued invoice. What now?",
          a: "Issued documents can't be edited or deleted, as the law requires. Issue a credit invoice against it in one click, then issue a corrected one. A receipt, proforma or delivery note is cancelled from its own page instead. A draft that isn't right yet can be discarded and made again.",
        },
        {
          q: "Can I really issue an invoice without logging in?",
          a: "Yes. After a one-time connection of InvoLoops to Claude (or another MCP client), you ask in plain language and Claude prepares the draft, shows it to you, and issues it once you confirm. The document is the same signed, numbered document you would issue from the app.",
        },
        {
          q: "Can my accountant get access?",
          a: "Yes. Invite them from Settings → Team with their own login. You decide whether they can change settings.",
        },
        {
          q: "Do I have to use both products?",
          a: "No. Use only invoicing, only expense insights, or both, all under the same account. Using both is what unlocks the profit view.",
        },
        {
          q: "Is there a limit on how many documents I can issue?",
          a: "New accounts can issue up to 10 documents a day for their first 7 days, then 30 a day. It guards a free service against abuse and isn't a plan limit. If your business needs more, write to us and we raise it.",
        },
        {
          q: "I pay for Claude. Why doesn't my key work?",
          a: "A Claude subscription (Pro or Max) is not an API key. Scanning needs a key from the Anthropic Console, which starts with sk-ant- and is billed per use, separately from the subscription. Issuing never needs a key.",
        },
        {
          q: "Can I continue the numbering from my previous software?",
          a: "Yes. In Settings → Business details → Document numbering, enter the next number for each document type. A series can be changed only until its first document is issued here, so set it first.",
        },
        {
          q: "I'm an Osek Patur. Can I use it?",
          a: "Yes. Issue receipts: an Osek Patur may not issue tax invoices. A document with no VAT needs no allocation number, and receipts and proformas are never sent to the Tax Authority.",
        },
        {
          q: "Does it replace my accountant?",
          a: "No. InvoLoops issues documents legally and shows you how the business is doing. It doesn't file VAT or income tax reports or prepare an annual report, and its profit and VAT figures are estimates. Keep your accountant for those.",
        },
        {
          q: "Can I leave and take my data?",
          a: "Yes. Export the Uniform Structure file or a Hashavshevet export at any time, and delete the account from Settings. Issued tax documents stay archived for the period the law requires.",
        },
        {
          q: "Does it work outside Israel?",
          a: "Yes. Templates, multi-currency, customers, email delivery, credit notes and all of Insights work for any business. The Tax Authority integration simply stays off.",
        },
      ],
    },
    finalCta: {
      title: "Your next invoice, in one sentence.",
      sub: "Free. Registered with the Israel Tax Authority. No credit card.",
      primary: "Create a free account",
      secondary: "Talk to us",
    },
  },
  he: {
    meta: {
      title: "תוכנה להפקת חשבוניות בחינם, עם ה־AI שלכם | InvoLoops",
      description:
        "מנפיקים חשבונית מס, קבלה או זיכוי במשפט אחד מתוך ה־AI שלכם. תוכנה חינמית להפקת חשבוניות, רשומה ברשות המסים, עם מספר הקצאה אוטומטי.",
      ogAlt: "InvoLoops: תנפיקו חשבוניות בקלות עם ה־AI האישי שלכם",
      ogEyebrow: "InvoLoops",
      ogTitle: "תנפיקו חשבוניות בקלות עם ה־AI האישי שלכם",
      ogSub: "רשומה ברשות המסים · בחינם · מתחברים ב־3 קליקים",
      appStudio: "תוכנה חינמית להפקת חשבוניות לעסקים בישראל: חשבונית מס, קבלה, חשבונית זיכוי, חשבון עסקה ותעודת משלוח, עם מספר הקצאה אוטומטי מרשות המסים.",
      appInsights: "תובנות הוצאות מבוססות AI: קריאת חשבוניות ספקים, הוצאות לפי ספק, רווח והערכת מע״מ, עם חיפוש מיידי והורדה כ־ZIP.",
    },
    ita: {
      badge: "תוכנה רשומה ברשות המסים",
      proof: "רשומה ברשות המסים",
    },
    nav: {
      demo: "איך זה עובד",
      studio: "הפקת חשבוניות",
      insights: "תובנות",
      ai: "AI ו־MCP",
      pricing: "מחיר",
      faq: "שאלות",
      license: "רישיון",
      login: "כניסה",
      cta: "הצטרפו בחינם",
    },
    hero: {
      titleLead: "תנפיקו חשבוניות בקלות",
      titleAccent: "עם ה־AI האישי שלכם",
      subtitle:
        "מחברים את ה־AI שלכם ל־InvoLoops ב־3 קליקים, והופכים אותו לתוכנה להנפקת חשבוניות. בחינם. ותוך עמידה מלאה בתנאים של רשות המסים.",
      primaryCta: "פתחו חשבון בחינם",
      secondaryCta: "ראו איך זה עובד",
      micro: ["בלי כרטיס אשראי", "בלי מנוי חודשי", "קוד פתוח"],
      worksWith: "עובד עם",
    },
    heroMockup: {
      appName: "ה־AI שלכם",
      prompt: "תנפיק חשבונית לישראל ישראלי. 15,000 ש״ח. עבור: שירותי פיתוח תוכנה.",
      drafting: "מכין טיוטה…",
      free: "חינם",
      invoice: {
        business: "העסק שלכם בע״מ",
        docTitle: "חשבונית מס",
        number: "2026-TI-000144",
        to: "לכבוד",
        customer: "ישראל ישראלי",
        line: "שירותי פיתוח תוכנה",
        subtotal: "סכום לפני מע״מ",
        vat: "מע״מ 18%",
        total: "סה״כ לתשלום",
        subtotalValue: "15,000.00 ₪",
        vatValue: "2,700.00 ₪",
        totalValue: "17,700.00 ₪",
        allocation: "מספר הקצאה",
        allocationValue: "התקבל מרשות המסים",
        signed: "חתום דיגיטלית",
      },
    },
    demo: {
      eyebrow: "ראו איך זה עובד",
      title: "כמה שניות. מהפרומט ועד החשבונית.",
      body: "מחברים את InvoLoops ל־ChatGPT או ל־Claude פעם אחת, ומאז מנפיקים חשבונית בכל פעם שצריך.",
      play: "הפעלה",
      close: "סגירה",
      chooseAi: "הסרטון עבור",
      videos: [
        { key: "connect", label: "חד פעמי", title: "מחברים פעם אחת" },
        { key: "issue", label: "בכל פעם שצריך", title: "מנפיקים כשצריך" },
      ],
      assistants: [
        {
          id: "chatgpt",
          name: "ChatGPT",
          duration: "1:25",
          videos: [
            { body: "מוסיפים את InvoLoops כתוסף ב־ChatGPT ומאשרים גישה.", duration: "0:41" },
            { body: "כותבים ל־ChatGPT מה צריך, והחשבונית יוצאת.", duration: "0:44" },
          ],
        },
        {
          id: "claude",
          name: "Claude",
          duration: "1:13",
          videos: [
            { body: "מוסיפים את InvoLoops כמחבר ב־Claude ומאשרים גישה.", duration: "0:41" },
            { body: "כותבים ל־Claude מה צריך, והחשבונית יוצאת.", duration: "0:32" },
          ],
        },
      ],
    },
    proof: [
      "מספרי הקצאה אוטומטיים",
      "חתימה דיגיטלית + QR",
      "ארכיון מוגן מפני שינויים",
      "קוד פתוח · AGPL-3.0",
    ],
    loop: {
      title: "שני הצדדים של העסק. לולאה אחת.",
      subtitle:
        "רוב הכלים רואים רק חצי: או את מה שאתם מוכרים, או את מה שאתם קונים. InvoLoops רואה את שניהם, ולכן יודע להגיד לכם כמה באמת הרווחתם.",
      items: [
        {
          tag: "כסף נכנס",
          product: "Studio",
          body: "מפיקים ושולחים ללקוחות מסמכים כחוק, ורואים מי עוד חייב לכם.",
        },
        {
          tag: "כסף יוצא",
          product: "Insights",
          body: "חשבוניות הספקים מגיעות במייל או בהעלאה, וה־AI קורא אותן בשבילכם.",
        },
        {
          tag: "רווח",
          product: "שניהם",
          body: "מה נשאר לכם בכיס, חודש אחרי חודש, בלי לחכות לרואה החשבון.",
        },
      ],
    },
    studio: {
      eyebrow: "InvoLoops Studio · חינם לגמרי",
      title: "כל מסמך שעסק בישראל צריך. ב־0 ₪.",
      body: "לא תקופת ניסיון, לא מסלול פרימיום ולא ״עד 5 חשבוניות בחודש״. כל סוגי המסמכים, לקוחות ללא הגבלה, בלי מנוי.",
      docTypesLabel: "סוגי מסמכים",
      docTypes: [
        "חשבונית מס",
        "חשבונית מס / קבלה",
        "קבלה",
        "חשבונית זיכוי",
        "חשבון עסקה (פרופורמה)",
        "תעודת משלוח",
      ],
      features: [
        {
          title: "מספר הקצאה, אוטומטית",
          body: "מעל סף חשבונית ישראל, המספר מתבקש מרשות המסים ברגע ההפקה ומודפס על המסמך. הלקוח שלכם יכול לקזז מע״מ, ואתם לא נכנסים לאף פורטל ממשלתי.",
        },
        {
          title: "חיוב הפוך (Reverse charge)",
          body: "הקונה חותם דיגיטלית על הסכמה לשאת במס, והחשבונית יוצאת ב־0% מע״מ עם מספר הקצאה מיוחד. תהליך שרוב תוכנות החשבוניות פשוט לא תומכות בו.",
        },
        {
          title: "זיכוי, אף פעם לא מחיקה",
          body: "מסמך שהופק נחתם וננעל. טעיתם? מפיקים חשבונית זיכוי מקושרת בלחיצה, עם תיעוד מלא בדיוק כמו שהחוק דורש.",
        },
        {
          title: "המיתוג שלכם, השפה שלכם",
          body: "לוגו, צבע ותבנית. עברית או אנגלית לכל לקוח, ו־₪, $, € או כל מטבע אחר.",
        },
        {
          title: "שליחה במייל ומעקב גבייה",
          body: "שולחים את ה־PDF החתום ישירות ללקוח. מסך ״מי חייב לי״ מראה מה עוד לא שולם, ובלחיצה מסמנים ששולם.",
        },
        {
          title: "חתום, מאורכב, ניתן לאימות",
          body: "כל מסמך נחתם דיגיטלית, מקבל קוד QR לאימות ונשמר בארכיון מוגן עם יומן ביקורת מלא.",
        },
      ],
      mockup: {
        windowTitle: "מסמך חדש",
        typeLabel: "סוג מסמך",
        type: "חשבונית מס",
        customerLabel: "לקוח",
        customer: "סטודיו כהן לעיצוב בע״מ",
        lineLabel: "פריט",
        line: "ייעוץ עיצוב · ספטמבר 2026",
        qty: "1",
        price: "3,500.00 ₪",
        issue: "הפקה ושליחה",
        previewBusiness: "העסק שלכם בע״מ",
        previewDocTitle: "חשבונית מס",
        previewNumber: "2026-TI-000143",
        previewTo: "לכבוד",
        subtotal: "סכום לפני מע״מ",
        vat: "מע״מ 18%",
        total: "סה״כ לתשלום",
        subtotalValue: "3,500.00 ₪",
        vatValue: "630.00 ₪",
        totalValue: "4,130.00 ₪",
        allocation: "מספר הקצאה",
        allocationValue: "התקבל מרשות המסים",
        signed: "חתום דיגיטלית",
      },
    },
    insights: {
      eyebrow: "InvoLoops Insights",
      title: "התובנות שאף מחולל חשבוניות לא נותן לכם.",
      body: "מעבירים חשבוניות ספקים במייל, גוררים PDF או מצלמים קבלה. ה־AI מחלץ ספק, תאריך, סכום ומע״מ, ואתם מקבלים תמונה חיה של העסק.",
      highlights: [
        {
          key: "vendors",
          title: "כמה שילמתם לכל ספק",
          body: "דירוג ספקים לפי הוצאה, מגמה חודשית והשוואה בין תקופות. תוך דקה תמצאו את המנוי ששכחתם לבטל.",
        },
        {
          key: "search",
          title: "חיפוש והורדה בשנייה",
          body: "מקלידים ״ביטוח״ ומקבלים את כל חשבוניות הביטוח של השנה. מסננים לפי ספק, תאריך או סכום, ומורידים הכול כ־ZIP אחד, או כקובץ Excel לרואה החשבון.",
        },
        {
          key: "profit",
          title: "רווח אמיתי, לא תחושת בטן",
          body: "הכנסות מול הוצאות, חודש מול חודש, והערכת מע״מ, הכול מאותם נתונים בדיוק.",
        },
      ],
      more: [
        {
          title: "קליטה מהמייל",
          body: "כתובת העברה אישית. שולחים אליה את חשבוניות הספקים, וזהו.",
        },
        {
          title: "תופס כפילויות",
          body: "אותה חשבונית הגיעה פעמיים? תדעו לפני שתשלמו פעמיים.",
        },
        {
          title: "שום דבר לא נספר בלי אישור",
          body: "לכל שדה שחולץ יש רמת ודאות. שום דבר לא נכנס לדוחות לפני שבדקתם.",
        },
        {
          title: "רואה החשבון בפנים",
          body: "הזמינו אותו עם כניסה והרשאות משלו. ייצוא מבנה אחיד וקובץ PCN874.",
        },
        {
          title: "ריבוי מטבעות",
          body: "כל חשבונית נשמרת במטבע המקורי, והדשבורד מציג סכומים במטבע שתבחרו.",
        },
      ],
      vendorMockup: {
        title: "הוצאות לפי ספק",
        period: "12 החודשים האחרונים",
        rows: [
          { name: "ענן ישיר אחסון", value: "18,420 ₪", pct: 100 },
          { name: "משרדים פלוס", value: "9,860 ₪", pct: 54 },
          { name: "דפוס הגליל", value: "7,240 ₪", pct: 39 },
          { name: "סלולר ואינטרנט", value: "4,980 ₪", pct: 27 },
          { name: "כלי עיצוב פרו", value: "2,310 ₪", pct: 13 },
        ],
        alert: "כלי עיצוב פרו: עלייה של 38% מהרבעון הקודם",
      },
      searchMockup: {
        query: "ביטוח",
        results: "4 חשבוניות · 12,640 ₪",
        rows: [
          { vendor: "מגן ביטוח עסקים", date: "02.09.2026", amount: "3,160 ₪" },
          { vendor: "מגן ביטוח עסקים", date: "01.06.2026", amount: "3,160 ₪" },
          { vendor: "מגן ביטוח עסקים", date: "03.03.2026", amount: "3,160 ₪" },
          { vendor: "מגן ביטוח עסקים", date: "04.01.2026", amount: "3,160 ₪" },
        ],
        zip: "הורדת ZIP",
        excel: "Excel",
      },
      profitMockup: {
        income: "הכנסות",
        expenses: "הוצאות",
        profit: "רווח",
        incomeValue: "48,250 ₪",
        expensesValue: "19,730 ₪",
        profitValue: "28,520 ₪",
        months: ["אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳"],
      },
    },
    ai: {
      eyebrow: "3 קליקים",
      title: "ככה מחברים את ה־AI שלכם.",
      steps: [
        {
          title: "מוסיפים מחבר",
          body: "כתובת אחת:",
          code: "involoops.com/api/mcp",
        },
        {
          title: "מתחברים פעם אחת",
          body: "אישור מאובטח (OAuth) מול החשבון שלכם. בלי להעתיק סיסמאות או מפתחות.",
        },
        {
          title: "פשוט מבקשים",
          body: "Claude מכין טיוטה, מראה לכם, ומפיק רק אחרי שאישרתם.",
        },
      ],
      askAlso: "ואפשר גם לשאול:",
      questions: [
        "כמה שילמתי לספקים ברבעון האחרון?",
        "מי עוד לא שילם לי?",
        "איזה ספק עלה הכי הרבה השנה?",
      ],
      devCta: "מפתחים: REST API מלא, Webhooks ו־OpenAPI",
      chat: {
        appName: "Claude",
        user1:
          "תפיק חשבונית מס לסטודיו כהן על 3,500 ₪ + מע״מ, ייעוץ עיצוב לספטמבר, ותשלח להם במייל",
        assistant1: "הכנתי טיוטה:",
        draftType: "חשבונית מס · סטודיו כהן לעיצוב בע״מ",
        draftLine: "ייעוץ עיצוב · ספטמבר 2026",
        draftTotal: "סה״כ כולל מע״מ 18%",
        draftTotalValue: "4,130.00 ₪",
        confirm: "להפיק ולשלוח?",
        user2: "כן",
        doneTitle: "הופקה חשבונית",
        doneNumber: "2026-TI-000143",
        doneAllocation: "התקבל מספר הקצאה",
        doneSent: "נשלחה ל־office@cohen-design.co.il",
        tools: ["create_outbound_invoice_draft", "issue_outbound_invoice", "send_outbound_invoice"],
      },
    },
    audience: {
      title: "בנוי בדיוק לאיך שעסקים בישראל עובדים",
      items: [
        {
          tag: "עוסק פטור",
          body: "קבלות ומסמכים בלי לשלם על תוכנה. הכנסות והוצאות במקום אחד.",
        },
        {
          tag: "עוסק מורשה",
          body: "חשבוניות מס עם מספר הקצאה, הערכת מע״מ ותמונה ברורה של ההוצאות.",
        },
        {
          tag: "חברה בע״מ",
          body: "חברי צוות עם הרשאות, תבנית אחידה לכולם, API ו־Webhooks למערכות שלכם.",
        },
        {
          tag: "רואי חשבון",
          body: "גישה לספרים של הלקוח בלי הסיסמה שלו, ייצוא מבנה אחיד וכל החשבוניות במקום אחד.",
        },
      ],
    },
    pricing: {
      title: "כמה זה עולה? כנראה כלום.",
      subtitle: "הנפקת חשבוניות היא תמיד בחינם. העלות היחידה, והיא אופציונלית, היא קריאת חשבוניות שהתקבלו בידי AI.",
      explainer: {
        title: "מתי משלמים משהו?",
        items: [
          {
            tag: "הנפקת חשבוניות",
            body: "חינם. בלי מפתח Claude ובלי תשלום, אף פעם.",
          },
          {
            tag: "קריאת חשבוניות שקיבלתם",
            body: "מעלים חשבונית מספק ו־Claude קורא אותה בשבילכם: שם הספק, סכום, מע״מ ועוד. הקריאה דורשת מפתח Claude API: שלכם, או שלנו במסלול החינמי.",
          },
          {
            tag: "מעדיפים בלי מפתח בכלל?",
            body: "ממשיכים להנפיק בחינם. תראו את החשבוניות שהנפקתם, אבל חישוב הכנסות ורווח אפשרי רק לאחר שחשבוניות שהתקבלו נקראו.",
          },
        ],
      },
      studio: {
        tag: "Studio · הפקת חשבוניות",
        price: "0 ₪",
        bullets: [
          "כל 6 סוגי המסמכים",
          "מספרי הקצאה מרשות המסים",
          "לקוחות ללא הגבלה",
          "תבניות ממותגות ושליחה במייל",
          "MCP ו־REST API",
        ],
        cta: "מתחילים להפיק",
      },
      byok: {
        tag: "Insights · מפתח Claude שלכם",
        price: "0 ₪",
        note: "משלמים ישירות ל־Anthropic, בדרך כלל אגורות בודדות לכל חשבונית שהתקבלה.",
        notNeeded: "נדרש רק לסריקת חשבוניות שקיבלתם. לעולם לא להנפקה.",
        bullets: [
          "כל יכולות Insights",
          "המפתח שלכם מוצפן",
          "מסירים אותו מתי שרוצים",
        ],
        cta: "מחברים מפתח משלכם",
      },
      ourKey: {
        tag: "Insights · המסלול החינמי שלנו",
        price: "0 ₪",
        note: "אין לכם מפתח Claude? השתמשו בשלנו, בחינם, לעד 10 חשבוניות שהתקבלו בחודש.",
        notNeeded: "נדרש רק לסריקת חשבוניות שקיבלתם. לעולם לא להנפקה.",
        bullets: [
          "בלי שום הגדרה",
          "10 חשבוניות שהתקבלו בחודש",
          "עוברים למפתח שלכם מתי שרוצים",
        ],
        cta: "משתמשים במפתח שלנו",
      },
      footnote: "קובצי PDF שכבר מכילים טקסט נקראים גם בלי מפתח AI. הנפקת חשבוניות אינה משתמשת ב־AI, ולכן אינה עולה כסף.",
      limits: {
        title: "מקום לגדול, על בסיס אמון",
        body: "כדי לשמור על הספרים של כולם מפני סיסמאות גנובות וסקריפטים שיצאו משליטה, חשבון חדש מתחיל עם מכסה יומית שגדלה ככל שהוא צובר היסטוריה. רוב העסקים לא מתקרבים אליה, ונפח גבוה נמצא במרחק מייל אחד.",
        headers: ["רמה", "מתי", "מסמכים ביום", "מחיר"],
        price: "חינם",
        rows: [
          ["חדש", "7 הימים הראשונים של החשבון", "10"],
          ["ותיק", "אחרי 7 הימים הראשונים, אוטומטית", "30"],
          ["אמין", "לפי בקשה, לעסק עם היסטוריית שימוש רציפה", "100"],
          ["מאומת", "לפי בקשה, לעסק שמחובר לרשות המסים", "300"],
          ["נפח גבוה", "לפי בקשה: ספרו לנו על העסק ועל הנפח הצפוי", "1,000"],
        ],
        cta: "מבקשים מכסה גבוהה יותר",
      },
      recommended: "מתחילים כאן",
    },
    trust: {
      title: "למה זה בחינם? (ומה הקאץ׳?)",
      body: "הקאץ׳ גלוי לעין. InvoLoops הוא קוד פתוח ברישיון AGPL-3.0: כל אחד יכול לראות איך התוכנה עובדת, ומי שרוצה — גם להוסיף לה יכולות ב־GitHub. אנחנו מאמינים שעסק קטן לא צריך לשלם מנוי חודשי רק כדי לעמוד בחוק. את הנפקת החשבוניות מממנות הצעות ממומנות של שותפים כמו רואי חשבון ובנקים, שתמיד מסומנות כממומנות. שותף מקבל את הפרטים שלכם רק אם ביקשתם שייצור איתכם קשר.",
      items: [
        {
          title: "הנתונים שלכם שייכים לכם",
          body: "כל רשומה משויכת לחשבון שלכם בלבד, ואפשר לייצא הכול בכל רגע.",
        },
        {
          title: "בלי קופסה שחורה",
          body: "כל מה שקורה בספרים שלכם רץ בקוד שכל אחד יכול לבדוק.",
        },
        {
          title: "נבנה לחוק הישראלי",
          body: "מספור רציף, חתימה דיגיטלית, ארכיון נעול ומספרי הקצאה, כחלק מהתכנון ולא כתוספת מאוחרת.",
        },
      ],
      github: "לקוד ב־GitHub",
    },
    faq: {
      title: "שאלות שאנשים שואלים",
      allQuestions: "לכל השאלות והתשובות",
      items: [
        {
          q: "זה באמת בחינם?",
          a: "כן. אנחנו לא גובים כסף על שום דבר. הנפקת מסמכים ב־Studio חינמית, בלי מפתח. קריאת חשבוניות שקיבלתם משתמשת ב־AI: מוסיפים מפתח Claude משלכם, או משתמשים בשלנו במסלול החינמי לעד 10 חשבוניות שהתקבלו בחודש.",
        },
        {
          q: "מתי צריך מפתח Claude API?",
          a: "רק לסריקת חשבוניות שקיבלתם, לעולם לא להנפקה. מעלים חשבונית מספק, אנחנו משתמשים ב־Claude כדי לקרוא אותה ומציגים לכם את המספרים שחולצו (סכום, מע״מ, שם הספק ועוד). לשם כך נדרש מפתח Claude API: מוסיפים מפתח משלכם ומשלמים ישירות ל־Anthropic, או משתמשים בשלנו במסלול החינמי לעד 10 חשבוניות שהתקבלו בחודש. מי שלא רוצה אף אחד מהם יכול להמשיך להנפיק חשבוניות בחינם, ופשוט יראה את מה שהנפיק, כי חישוב הכנסות ורווח אפשרי רק לאחר שחשבוניות שהתקבלו נקראו.",
        },
        {
          q: "זה יישאר בחינם?",
          a: "בכנות, אנחנו לא יכולים להבטיח מה יהיה בעתיד, אבל כרגע אין לנו שום תוכנית לגבות על זה כסף. ובכל מקרה, אתם לא מתחייבים לכלום: אין חוזה ואין התחייבות, אפשר לייצא את כל הנתונים ולעזוב מתי שרוצים.",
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
          q: "חשבונית מס, חשבונית מס / קבלה או קבלה: מה להפיק?",
          a: "חשבונית מס, כשגובים מע״מ והתשלום עוד לא התקבל. חשבונית מס / קבלה, כשגובים מע״מ והתשלום מתקבל באותו רגע. קבלה, כשמקבלים תשלום, למשל מול חשבונית מס שכבר הופקה, או כעוסק פטור.",
        },
        {
          q: "מה זה חשבון עסקה (פרופורמה)?",
          a: "דרישת תשלום שאינה מסמך מס. שולחים אותה לפני שמקבלים את הכסף, ומפיקים חשבונית מס כשהתשלום מגיע. InvoLoops מפיקה חשבונות עסקה ותעודות משלוח לצד מסמכי המס.",
        },
        {
          q: "טעיתי בחשבונית שכבר הופקה. מה עושים?",
          a: "מסמך שהופק לא ניתן לעריכה או למחיקה, כפי שהחוק דורש. מפיקים מולו חשבונית זיכוי בלחיצה, ואז חשבונית מתוקנת. קבלה, חשבון עסקה או תעודת משלוח מבטלים מהעמוד של המסמך עצמו. טיוטה שעוד לא נכונה אפשר למחוק וליצור מחדש.",
        },
        {
          q: "באמת אפשר להפיק חשבונית בלי להתחבר לאתר?",
          a: "כן. אחרי חיבור חד־פעמי של InvoLoops ל־Claude (או ללקוח MCP אחר), מבקשים בשפה פשוטה, ו־Claude מכין טיוטה, מראה לכם ומפיק אחרי שאישרתם. המסמך זהה למסמך שהייתם מפיקים מהאפליקציה: חתום וממוספר.",
        },
        {
          q: "רואה החשבון שלי יכול לקבל גישה?",
          a: "כן. מזמינים אותו מהגדרות ← צוות, עם כניסה משלו. אתם מחליטים אם הוא יכול לשנות הגדרות.",
        },
        {
          q: "חייבים להשתמש בשני המוצרים?",
          a: "לא. אפשר רק להפיק חשבוניות, רק לנהל הוצאות, או את שניהם, תחת אותו חשבון. השילוב של שניהם הוא מה שפותח את מסך הרווח.",
        },
        {
          q: "יש הגבלה על כמות המסמכים?",
          a: "חשבון חדש יכול להפיק עד 10 מסמכים ביום בשבעת הימים הראשונים, ואחר כך 30 ביום. זו הגנה על שירות חינמי מפני ניצול לרעה ולא מגבלת חבילה. אם העסק צריך יותר, כתבו לנו ונגדיל.",
        },
        {
          q: "יש לי מנוי ל־Claude. למה המפתח לא עובד?",
          a: "מנוי Claude (Pro או Max) הוא לא מפתח API. לסריקה צריך מפתח מ־Anthropic Console, שמתחיל ב־sk-ant- ומחויב לפי שימוש, בנפרד מהמנוי. להנפקה לא צריך מפתח בכלל.",
        },
        {
          q: "אפשר להמשיך את המספור מהתוכנה הקודמת?",
          a: "כן. בהגדרות ← פרטי העסק ← מספור מסמכים, מזינים את המספר הבא לכל סוג מסמך. אפשר לשנות סדרה רק עד שהמסמך הראשון בה הופק כאן, אז כדאי להגדיר לפני ההפקה.",
        },
        {
          q: "אני עוסק פטור. זה מתאים לי?",
          a: "כן. מפיקים קבלות: עוסק פטור לא רשאי להפיק חשבוניות מס. מסמך בלי מע״מ לא צריך מספר הקצאה, וקבלות וחשבונות עסקה לא נשלחים לרשות המסים.",
        },
        {
          q: "זה מחליף את רואה החשבון?",
          a: "לא. InvoLoops מפיקה מסמכים כחוק ונותנת תמונה של מצב העסק. היא לא מגישה דוחות מע״מ או מס הכנסה ולא מכינה דוח שנתי, ונתוני הרווח והמע״מ בה הם הערכה. לכל אלה כדאי להישאר עם רואה החשבון.",
        },
        {
          q: "אפשר לעזוב ולקחת את הנתונים?",
          a: "כן. מייצאים קובץ מבנה אחיד או ייצוא לחשבשבת מתי שרוצים, ומוחקים את החשבון מההגדרות. מסמכי מס שהופקו נשמרים בארכיון לתקופה שהחוק מחייב.",
        },
        {
          q: "זה עובד גם מחוץ לישראל?",
          a: "כן. תבניות, ריבוי מטבעות, לקוחות, שליחה במייל, זיכויים וכל Insights עובדים לכל עסק. החיבור לרשות המסים פשוט נשאר כבוי.",
        },
      ],
    },
    finalCta: {
      title: "החשבונית הבאה שלכם — במשפט אחד.",
      sub: "חינם. רשומה ברשות המסים. בלי כרטיס אשראי.",
      primary: "פתחו חשבון בחינם",
      secondary: "דברו איתנו",
    },
  },
} as const;

export type LandingCopy = (typeof landingCopy)[keyof typeof landingCopy];
