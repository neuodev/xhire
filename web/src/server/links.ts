import "server-only";

import { hosts, route } from "@xhire/common";

/**
 * This app's public origin, by the environment (@xhire/common, hosts.ts):
 *   next build (production) → https://xhire.net
 *   next dev                → http://localhost:3000
 */
export function appOrigin(): string {
	return hosts().app;
}

/** The public link to a job, xhire.net/<code>, which the recruiter shares with candidates. */
export function jobLink(code: string): string {
	return route("posting", { code }, { origin: appOrigin() });
}
