import { matchRoute, ROUTES, type RouteName } from "@xhire/common";

const NAMES = Object.keys(ROUTES).filter((name): name is RouteName => name in ROUTES);

/**
 * The page a path is, as its route's pattern, so that ids never split a page in many:
 *   /                 → /
 *   /r/jobs/8f3k2     → /r/jobs/:id
 *   /sign-in/factor-one (no route of ours) → itself
 * Static routes come before /:code in ROUTES, so /onboarding is never taken for a job's code.
 */
export function pageOf(path: string): string {
	const name = NAMES.find((route) => matchRoute(route, path));
	if (name === undefined) return path;
	return ROUTES[name];
}
