import type { ReactNode } from "react";

import { Skeleton, varied } from "@/components/common/skeleton";

/**
 * One step of a timeline, in an `<ol className="flex flex-col">`: its marker in a 24px cell, on the
 * line joining the steps, which runs down from each marker but the last's, and what it says beside
 * it. `current` marks the one the timeline has reached, for screen readers.
 */
export function TimelineStep({
	marker,
	current = false,
	children,
}: {
	marker: ReactNode;
	current?: boolean;
	children: ReactNode;
}) {
	return (
		<li
			aria-current={current ? "step" : undefined}
			className="group relative flex gap-4 pb-6 last:pb-0"
		>
			<span
				aria-hidden
				className="absolute start-[11px] top-7 bottom-1 w-px bg-hairline group-last:hidden"
			/>
			<span className="flex size-6 shrink-0 items-center justify-center">{marker}</span>
			<div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>
		</li>
	);
}

/** A timeline while it loads: its steps' names, known before anything is read. */
export function StepsSkeleton({ names }: { names: readonly string[] }) {
	return (
		<ol aria-hidden className="flex flex-col">
			{names.map((name, index) => (
				<StepSkeleton key={name} name={name} index={index} />
			))}
		</ol>
	);
}

/** A step while it loads, its text as wide as its place makes it (varied). */
function StepSkeleton({ name, index }: { name: string; index: number }) {
	return (
		<TimelineStep marker={<Skeleton className="size-4 rounded-full" />}>
			<h3 className="text-label-sm text-ink">{name}</h3>
			<Skeleton className="h-3.5" width={varied(index, { min: 45, max: 90, unit: "%" })} />
		</TimelineStep>
	);
}
