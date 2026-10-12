import "server-only";

import { route } from "@xhire/common";
import { z } from "zod";

/**
 * The public link to a job, xhire.net/<code>, which the recruiter shares with candidates.
 * APP_URL is this app's public origin (http://localhost:3000 locally).
 */
export function jobLink(code: string): string {
	const origin = z.url({ protocol: /^https?$/ }).parse(process.env.APP_URL);
	return route("posting", { code }, { origin });
}
