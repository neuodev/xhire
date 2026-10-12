/**
 * Which build this is. Next sets NODE_ENV itself, and inlines it in client bundles too, so this
 * works on the server and in the browser alike:
 *   pnpm web dev            "development"  isDev() is true
 *   next build (any deploy) "production"   isDev() is false
 *   vitest                  "test"         isDev() is false
 */
export function isDev(): boolean {
	return process.env.NODE_ENV === "development";
}
