/**
 * Business detail tabs, in display order. A plain module (not the client
 * component) because the server page validates `?tab=` against it — values
 * exported from a "use client" file reach the server as references, not data.
 */
export const BUSINESS_TABS = ["overview", "invoices", "customers", "members", "billing", "ai", "ita", "activity"] as const;
export type BusinessTab = (typeof BUSINESS_TABS)[number];
