"use client";

/**
 * Opens the parts of an application. A part is a query on the application's one page
 * (address.ts), which reads only the part it names: moving to another asks the server for it, as
 * any link does, while the page's layout (the crumbs, the tabs, the pager) stays on screen.
 */

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ComponentProps, type ReactNode, useEffect, useRef } from "react";

import {
	type Address,
	keepFilters,
	readAddress,
} from "@/components/applicants/application/address";

/** The part the address names. */
export function useAddress(): Address {
	return readAddress(Object.fromEntries(useSearchParams()));
}

/**
 * A link to a part of this application, keeping the filters of the list it was opened from:
 *   href "/a?tab=analysis", at "/a?tab=screening&state=todo" → "/a?tab=analysis&state=todo"
 */
export function AddressLink({ href, ...link }: ComponentProps<typeof Link> & { href: string }) {
	return <Link {...link} href={keepFilters(href, useSearchParams())} prefetch={false} />;
}

/**
 * The part open, back at the top of the page's scroller, its parent, as it opens: keyed by its
 * address on the page, so each part opens at its top rather than where the last one was left. No
 * box of its own (contents), so the part fills the page as if placed there directly.
 */
export function OpenPart({ children }: { children: ReactNode }) {
	const place = useRef<HTMLDivElement>(null);

	useEffect(() => {
		place.current?.parentElement?.scrollTo({ top: 0 });
	}, []);

	return (
		<div ref={place} className="contents">
			{children}
		</div>
	);
}
