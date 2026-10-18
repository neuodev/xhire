"use client";

import { safePromise } from "@xhire/common";
import { useEffect, useEffectEvent, useRef } from "react";

import { Skeleton } from "@/components/common/skeleton";

type NextPageProps<Page> = {
	/** Where the next page starts; null after the last. */
	from: string | null;
	load(from: string): Promise<Page>;
	onLoad(page: Page): void;
	/** What screen readers hear while it loads. */
	label: string;
};

/**
 * The end of a list of jobs while there are more: skeleton rows, which load the next page once
 * they come within a screen of view. Key it by where the page starts, so each loads once.
 */
export function NextPage<Page>({ from, load, onLoad, label }: NextPageProps<Page>) {
	const end = useRef<HTMLLIElement>(null);
	// The latest onLoad, called from the observer without restarting it.
	const loaded = useEffectEvent((page: Page) => onLoad(page));

	useEffect(() => {
		const element = end.current;
		if (element === null || from === null) return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return;
				observer.disconnect();
				void loadPage(load(from), loaded);
			},
			{ rootMargin: "100% 0px" },
		);
		observer.observe(element);
		return () => observer.disconnect();
	}, [from, load]);

	if (from === null) return null;
	return (
		<li ref={end} role="status">
			<span className="sr-only">{label}</span>
			<span className="flex flex-col divide-y divide-hairline">
				<RowSkeleton />
				<RowSkeleton />
			</span>
		</li>
	);
}

/** Waits for a page; a failure is logged, and the skeletons stay. */
async function loadPage<Page>(loading: Promise<Page>, onLoad: (page: Page) => void) {
	const page = await safePromise(loading);
	if (page.errored()) return console.error("could not load more jobs", page.error());
	onLoad(page.unwrap());
}

function RowSkeleton() {
	return (
		<span className="flex items-center gap-4 px-6 py-4">
			<Skeleton className="size-2 rounded-full" />
			<span className="flex flex-1 flex-col gap-2">
				<Skeleton className="h-4 w-56" />
				<Skeleton className="h-3 w-40" />
			</span>
		</span>
	);
}
