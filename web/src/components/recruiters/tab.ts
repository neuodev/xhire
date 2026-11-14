import { z } from "zod";

/**
 * The recruiter's settings tabs, as their address says them, which the page and its chips read
 * alike:
 *   /r/settings             → account
 *   /r/settings?tab=company → company
 * Anything else opens the first.
 */
export const SettingsTabSchema = z.enum(["account", "company"]).catch("account");

/** One of the recruiter's settings tabs. */
export type SettingsTab = z.infer<typeof SettingsTabSchema>;
