/**
 * Page keys the help agent may navigate to, mapped to real app routes.
 *
 * The agent's `involoops_navigate` tool sends one of these keys (the enum lives
 * on the TalkToPC agent). Keeping the map here means a route rename is a normal
 * app deploy and never touches the CDN embed.
 */
export const HELP_ROUTES = {
  app: "/",
  "money-in": "/money-in",
  "money-out": "/money-out",
  invoices: "/invoices",
  upload: "/invoices/upload",
  pending: "/pending",
  duplicates: "/duplicates",
  vendors: "/vendors",
  outbound: "/outbound",
  "new-invoice": "/outbound/new",
  "new-credit": "/outbound/new-credit",
  collections: "/outbound/collections",
  clients: "/customers",
  items: "/outbound/products",
  "tax-estimates": "/outbound/tax-estimates",
  "uniform-structure": "/outbound/uniform-structure",
  hashavshevet: "/outbound/hashavshevet",
  ita: "/settings/ita-integration",
  projects: "/outbound/projects",
  settings: "/settings",
  business: "/creator/business-details",
  template: "/creator/template",
  "api-keys": "/settings/api-keys",
  tutorials: "/tutorials",
  "ita-guide": "/tutorials/ita-integration",
  "payment-links": "/outbound/payment-links",
  payments: "/settings/payments",
  contact: "/contact",
} as const;

export type HelpPageKey = keyof typeof HELP_ROUTES;

export function isHelpPageKey(key: string): key is HelpPageKey {
  return Object.prototype.hasOwnProperty.call(HELP_ROUTES, key);
}

/**
 * Pages the agent can be on but never navigates to by key (they need an id).
 * First match wins; each has its own guide under docs/help-pages.
 */
const DETAIL_PAGES: [RegExp, string][] = [
  [/^\/invoices\/upload(\/|$)/, "upload"],
  [/^\/invoices\/[^/]+$/, "invoice-detail"],
  [/^\/customers\/import$/, "clients-import"],
  [/^\/customers\/[^/]+$/, "client-detail"],
  [/^\/outbound\/products\/import$/, "items-import"],
  [/^\/vendors\/[^/]+$/, "vendor-detail"],
  [/^\/outbound\/projects\/[^/]+$/, "project-detail"],
  [/^\/outbound\/payment-links\/new$/, "payment-link-new"],
  [/^\/outbound\/payment-links\/[^/]+$/, "payment-link-detail"],
  [/^\/settings\/payments\/grow$/, "payments-grow"],
  [/^\/outbound\/[^/]+\/credit$/, "new-credit"],
  [
    /^\/outbound\/(?!new$|new-credit$|collections$|tax-estimates$|uniform-structure$|hashavshevet|projects|products|payment-links)[^/]+$/,
    "document",
  ],
];

/** Every key that has a guide file: navigable pages plus the detail pages. */
export const HELP_GUIDE_KEYS: readonly string[] = [
  ...Object.keys(HELP_ROUTES),
  ...DETAIL_PAGES.map(([, key]) => key),
].filter((k, i, all) => all.indexOf(k) === i);

/** Longest matching route wins, so /outbound/new is not reported as /outbound. */
const BY_LENGTH = (Object.entries(HELP_ROUTES) as [HelpPageKey, string][]).sort(
  (a, b) => b[1].length - a[1].length,
);

export function pageKeyForPath(pathname: string): string {
  if (pathname === "/") return "app";
  for (const [re, key] of DETAIL_PAGES) if (re.test(pathname)) return key;
  for (const [key, route] of BY_LENGTH) {
    if (route === "/") continue;
    if (pathname === route || pathname.startsWith(`${route}/`)) return key;
  }
  return "";
}
