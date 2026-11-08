"use client";

import { useLinkStatus } from "next/link";

/**
 * Inside a link, whether its navigation is under way: an empty marker the link's style reads
 * (has-data-pending). Next's useLinkStatus answers only inside a Link.
 */
export function Pending() {
	const { pending } = useLinkStatus();
	if (!pending) return null;
	return <span data-pending hidden />;
}
