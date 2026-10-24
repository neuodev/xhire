"use client";

import { useEffect, useState } from "react";

import type { Heading } from "@/blog/parse";

/**
 * Where a heading counts as the one being read: from just under the sticky header (its 64px and
 * some air) to 70% of the way down the screen, so the section on top is current, not the next.
 */
const READING_BAND = "-80px 0px -70% 0px";

/**
 * A post's table of contents: its `##` and `###` sections, the one being read marked as it
 * scrolls, under `label`, in the post's language as the rest of it. Nothing for a post with no
 * sections.
 */
export function Contents({ headings, label }: { headings: Heading[]; label: string }) {
	const current = useCurrent(headings);
	if (headings.length === 0) return null;

	return (
		<nav aria-label={label} className="flex flex-col gap-3">
			<p className="text-mono-eyebrow text-mute uppercase">{label}</p>
			<ul className="flex flex-col gap-2 border-hairline border-s">
				{headings.map((heading) => (
					<Section key={heading.id} heading={heading} current={heading.id === current} />
				))}
			</ul>
		</nav>
	);
}

/** A section's link, a step in for a `###`, and marked while it is the one being read. */
function Section({ heading, current }: { heading: Heading; current: boolean }) {
	const marked = current ? "location" : undefined;
	return (
		<li className="data-[depth=3]:ps-3" data-depth={heading.depth}>
			<a
				href={`#${heading.id}`}
				aria-current={marked}
				data-track="blog-contents"
				className="-ms-px block border-transparent border-s-2 ps-3 text-body text-body-md transition-colors hover:text-ink aria-[current=location]:border-ink aria-[current=location]:font-medium aria-[current=location]:text-ink"
			>
				{heading.text}
			</a>
		</li>
	);
}

/** The id of the section being read, the first until the reader scrolls. */
function useCurrent(headings: Heading[]): string | null {
	const [current, setCurrent] = useState(headings.at(0)?.id ?? null);

	useEffect(() => {
		const elements = headings.flatMap(({ id }) => {
			const element = document.getElementById(id);
			if (element === null) return [];
			return [element];
		});
		const observer = new IntersectionObserver(
			(entries) => {
				const top = entries
					.filter((entry) => entry.isIntersecting)
					.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
					.at(0);
				if (top !== undefined) setCurrent(top.target.id);
			},
			{ rootMargin: READING_BAND },
		);
		for (const element of elements) observer.observe(element);
		return () => observer.disconnect();
	}, [headings]);

	return current;
}
