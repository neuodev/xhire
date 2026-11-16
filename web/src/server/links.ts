import "server-only";

import { hosts, route } from "@xhire/common";

import { readCurrentDeployment } from "@/deployment/current";

/**
 * This app's public URL, by the environment and the request's deployment (@xhire/common,
 * hosts.ts):
 *   production, a request to p.xhire.net → https://p.xhire.net
 *   production, a request to xhire.net   → https://xhire.net
 *   next dev                             → http://localhost:3000
 */
export function appOrigin(): string {
	return hosts().appUrlByDeployment[readCurrentDeployment()];
}

/** The public link to a job, xhire.net/<code>, which the recruiter shares with candidates. */
export function jobLink(code: string): string {
	return route("posting", { code }, { origin: appOrigin() });
}
