import "server-only";

import { type ParamRouteName, type ParsedRouteParams, parseRouteParams } from "@xhire/common";
import { notFound } from "next/navigation";

/**
 * A page's or layout's params as its route's parameters, each parsed into what it names
 * (ROUTE_PARAMS in @xhire/common), as requireCandidate gives the candidate: the parameters, or
 * the page ends there as not found when one names no such thing.
 *   ("cApplication", { id: "e05283d7-22ab-4605-b0c6-6ad8e727ff55" }) → { id: ApplicationId }
 *   ("cApplication", { id: "nope" }) → not found
 */
export async function requireParams<Name extends ParamRouteName>(
	name: Name,
	params: Promise<unknown>,
): Promise<ParsedRouteParams<Name>> {
	const parsed = parseRouteParams(name, await params);
	if (parsed === null) notFound();
	return parsed;
}
