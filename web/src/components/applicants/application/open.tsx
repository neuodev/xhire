"use client";

/**
 * Opens the parts of an application in the browser. The page arrives with every part already read,
 * so moving between them only changes the address and asks the server for nothing.
 */

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Activity, type ComponentProps, type ReactNode, useEffect, useRef } from "react";

import {
	type Address,
	addressKey,
	keepFilters,
	readAddress,
} from "@/components/applicants/application/address";

/** The part the address names. */
export function useAddress(): Address {
	return readAddress(Object.fromEntries(useSearchParams()));
}

/**
 * A link to a part of this application, opened in place, keeping the list's filters; a new tab
 * still loads it whole.
 */
export function AddressLink({ href, ...link }: ComponentProps<typeof Link> & { href: string }) {
	const target = keepFilters(href, useSearchParams());
	return (
		<Link
			{...link}
			href={target}
			prefetch={false}
			onNavigate={(event) => {
				event.preventDefault();
				window.history.pushState(null, "", target);
			}}
		/>
	);
}

/**
 * Every part, by addressKey, the address's on screen and back at the top of the page's scroller, its
 * parent. No box of its own (contents), so a part fills the page as if placed there directly.
 */
export function OpenPanel({ panels }: { panels: Readonly<Record<string, ReactNode>> }) {
	const open = addressKey(useAddress());
	const place = useRef<HTMLDivElement>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `open` is what moves it back to the top.
	useEffect(() => {
		place.current?.parentElement?.scrollTo({ top: 0 });
	}, [open]);

	return (
		<div ref={place} className="contents">
			{Object.entries(panels).map(([key, panel]) => (
				<Part key={key} open={key === open}>
					{panel}
				</Part>
			))}
		</div>
	);
}

/**
 * A part, drawn ahead while hidden so it opens at once, and keeping its state (the files open) when
 * left. Effects run only while it shows, so the code viewer downloads nothing until it is opened.
 */
function Part({ open, children }: { open: boolean; children: ReactNode }) {
	return <Activity mode={open ? "visible" : "hidden"}>{children}</Activity>;
}
