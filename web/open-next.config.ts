import { defineCloudflareConfig } from "@opennextjs/cloudflare";

/**
 * Defaults for now. Incremental cache (R2) and tag cache (D1) are wired here once pages
 * use ISR or revalidateTag.
 */
export default defineCloudflareConfig();
