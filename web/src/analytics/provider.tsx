"use client";

import { usePathname } from "next/navigation";
import { useLocale } from "next-intl";
import { useEffect } from "react";

import { watchClicks } from "@/analytics/clicks";
import { forget, identify, isTracking, register, track } from "@/analytics/client";
import type { Identity } from "@/analytics/identity";
import { pageOf } from "@/analytics/page";
import { watchSections } from "@/analytics/sections";

/**
 * Tracks every page from the root layout: views, sections, clicks, the language and who is
 * signed in (`identity`, read by the layout; null for a visitor). Renders nothing, and does
 * nothing without a Mixpanel token.
 */
export function Analytics({
	identity,
}: {
	/** Who is signed in, read by the root layout; null for a visitor. */
	identity: Identity | null;
}) {
	if (!isTracking()) return null;
	return <Tracker identity={identity} />;
}

/**
 * What Analytics watches once Mixpanel is on: the page's language on every event, every click on
 * a `data-track`, each page viewed and its sections seen, and who is signed in.
 */
function Tracker({
	identity,
}: {
	/** Who is signed in; null for a visitor. */
	identity: Identity | null;
}) {
	const pathname = usePathname();
	const locale = useLocale();

	/** The language, sent with every event from here on, again whenever it changes. */
	useEffect(() => register({ locale }), [locale]);
	/** Every click on a button or link, watched once for the whole app (analytics/clicks.ts). */
	useEffect(watchClicks, []);
	/**
	 * Each page viewed, by its route's pattern, and its sections as they scroll into view:
	 *   /r/jobs/8f3k2 → page-viewed { page: "/r/jobs/:id" }
	 */
	useEffect(() => {
		const page = pageOf(pathname);
		track("page-viewed", { page });
		return watchSections(page);
	}, [pathname]);
	useIdentity(identity);

	return null;
}

/**
 * Identifies whoever is signed in, with their type, and forgets any remembered user while no one
 * is.
 */
function useIdentity(
	/** Who is signed in; null for a visitor. */
	identity: Identity | null,
) {
	/** Its parts, so a new object for the same user does not identify them again. */
	const id = identity?.id;
	const type = identity?.type;

	/** Identifies the user once they sign in, and forgets them once they sign out. */
	useEffect(() => {
		if (id === undefined || type === undefined) return forget();
		identify(id, type);
	}, [id, type]);
}
