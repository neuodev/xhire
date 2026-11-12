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
export function Analytics({ identity }: { identity: Identity | null }) {
	if (!isTracking()) return null;
	return <Tracker identity={identity} />;
}

function Tracker({ identity }: { identity: Identity | null }) {
	const pathname = usePathname();
	const locale = useLocale();

	useEffect(() => register({ locale }), [locale]);
	useEffect(watchClicks, []);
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
function useIdentity(identity: Identity | null) {
	const id = identity?.id;
	const type = identity?.type;

	useEffect(() => {
		if (id === undefined || type === undefined) return forget();
		identify(id, type);
	}, [id, type]);
}
