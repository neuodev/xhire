import "server-only";

import { route } from "@xhire/common";
import { z } from "zod";

/**
 * This app's public origin, from APP_URL: https://xhire.net in production, http://localhost:3000
 * locally. Throws when APP_URL is missing or not an http(s) URL.
 */
export function appOrigin(): string {
	return z.url({ protocol: /^https?$/ }).parse(process.env.APP_URL);
}

/** The public link to a job, xhire.net/<code>, which the recruiter shares with candidates. */
export function jobLink(code: string): string {
	return route("posting", { code }, { origin: appOrigin() });
}
