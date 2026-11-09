import { z } from "zod";

/**
 * A company's tabs, as its address says them, which the page and the bar of chips read alike:
 *   /admin/companies/org_1                  → members
 *   /admin/companies/org_1?tab=usage        → usage
 *   /admin/companies/org_1?tab=transactions → transactions
 * Anything else opens the first.
 */
export const CompanyTabSchema = z.enum(["members", "usage", "transactions"]).catch("members");

/** One of a company's tabs. */
export type CompanyTab = z.infer<typeof CompanyTabSchema>;
