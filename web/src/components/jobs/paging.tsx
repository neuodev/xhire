"use client";

import { safePromise } from "@xhire/common";
import { useEffect, useEffectEvent, useRef } from "react";

import { Skeleton } from "@/components/common/skeleton";

/** NextPage's props. */
type NextPageProps<Page> = {
	/** Where the next page starts; null after the last. */
	from: string | null;
	/** Loads the page starting at `from`. */
	load(from: string): Promise<Page>;
	/** Told the page once it has loaded. */
	onLoad(page: Page): void;
	/** What screen readers hear while it loads. */
	label: string;
	/**
	 * The shape of the rows on their way: the recruiter's jobs, a Linear list of 36px lines
	 * (`list`); or the candidate's openings, taller rows of a title over a detail (`cards`).
	 */
	look?: RowLook;
};

/** The two shapes a list of jobs has: Linear's dense lines, or the openings' taller rows. */
type RowLook = "list" | "cards";

/**
 * The end of a list of jobs while there are more: two skeleton rows in the list's shape, which
 * load the next page once they come within a screen of view. Key it by where the page starts, so
 * each loads once.
 */
export function NextPage<Page>({ from, load, onLoad, label, look = "cards" }: NextPageProps<Page>) {
	const end = useRef<HTMLLIElement>(null);
	// The latest onLoad, called from the observer without restarting it.
	const loaded = useEffectEvent((page: Page) => onLoad(page));

	/** Loads the next page once the skeleton rows come within a screen (100%) of view, once. */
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
			<span className={STACKS[look]}>
				<RowSkeleton look={look} />
				<RowSkeleton look={look} />
			</span>
		</li>
	);
}

/** The skeleton rows' stack: a Linear list's lines have no rule between them, the cards' do. */
const STACKS: Record<RowLook, string> = {
	list: "flex flex-col",
	cards: "flex flex-col divide-y divide-hairline",
};

/** Waits for a page; a failure is logged, and the skeletons stay. */
async function loadPage<Page>(loading: Promise<Page>, onLoad: (page: Page) => void) {
	const page = await safePromise(loading);
	if (page.errored()) return console.error("could not load more jobs", page.error());
	onLoad(page.unwrap());
}

/** One row on its way, in the list's shape (RowLook). */
function RowSkeleton({ look }: { look: RowLook }) {
	if (look === "list") return <LineSkeleton />;
	return (
		<span className="flex items-center gap-4 px-6 py-4">
			<Skeleton inline className="block size-2 rounded-full" />
			<span className="flex flex-1 flex-col gap-2">
				<Skeleton inline className="block h-4 w-56" />
				<Skeleton inline className="block h-3 w-40" />
			</span>
		</span>
	);
}

/**
 * A job's 36px line on its way, as the jobs list draws one (jobs/list.tsx): its status icon, its
 * title, its basics, and its date at the end, inset 16px as a row is (rowVariants).
 */
function LineSkeleton() {
	return (
		<span className="flex h-9 items-center gap-3 px-4">
			<Skeleton inline className="block size-3.5 rounded-full" />
			<Skeleton inline className="block h-3.5 w-48" />
			<Skeleton inline className="block h-3 w-40" />
			<Skeleton inline className="ms-auto block h-3 w-12" />
		</span>
	);
}
