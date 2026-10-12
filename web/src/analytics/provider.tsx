"use client";

import { useUser } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
import { useLocale } from "next-intl";
import { useEffect } from "react";

import { watchClicks } from "@/analytics/clicks";
import { forget, identify, isTracking, register, track } from "@/analytics/client";
import { pageOf } from "@/analytics/page";
import { watchSections } from "@/analytics/sections";
import { roleOf } from "@/auth/metadata";

/**
 * Tracks every page from the root layout: views, sections, clicks, the language and who is
 * signed in. Renders nothing, and does nothing without a Mixpanel token.
 */
export function Analytics() {
	if (!isTracking()) return null;
	return <Tracker />;
}

function Tracker() {
	const pathname = usePathname();
	const locale = useLocale();

	useEffect(() => register({ locale }), [locale]);
	useEffect(watchClicks, []);
	useEffect(() => {
		const page = pageOf(pathname);
		track("page-viewed", { page });
		return watchSections(page);
	}, [pathname]);
	useIdentity();

	return null;
}

/**
 * Identifies whoever signs in by their Clerk id, and forgets any remembered user while no one
 * is signed in. The role is exactly the one Clerk's metadata names, or null when it names none:
 * a user is never assumed to be a recruiter.
 */
function useIdentity() {
	const { isLoaded, user } = useUser();
	const id = user?.id;
	const role = roleOf(user?.unsafeMetadata);

	useEffect(() => {
		if (!isLoaded) return;
		if (id) identify(id, role);
		else forget();
	}, [isLoaded, id, role]);
}
