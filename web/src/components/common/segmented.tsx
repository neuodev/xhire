"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import type { LucideIcon } from "lucide-react";

/** One side of a segmented control: what it stands for, its label and its icon. */
export type Segment<Value extends string> = { value: Value; label: string; icon: LucideIcon };

/**
 * Linear's segmented control (DESIGN.md §7), as our view tabs draw it (ChipLink): 28px pills side
 * by side, sharing the width, each on the control's fill edged by its 0.5px ring, the picked one
 * filled grey (tab-active). One side is always picked. A radio group to the keyboard and screen
 * readers, so the arrow keys move it; `label` names it for them.
 *
 *   ( 🏢 For companies )( 👤 For candidates )
 */
export function Segmented<Value extends string>({
	segments,
	value,
	label,
	track,
	onChange,
}: {
	segments: readonly Segment<Value>[];
	value: Value;
	label: string;
	/** The analytics id each side is tracked under, as <track>-<value>. */
	track: string;
	onChange(value: Value): void;
}) {
	/** The side picked, by its value: Base UI hands it back untyped. */
	function pick(next: unknown) {
		const picked = segments.find((segment) => segment.value === next);
		if (picked !== undefined) onChange(picked.value);
	}

	return (
		<RadioGroup
			value={value}
			onValueChange={pick}
			aria-label={label}
			className="grid auto-cols-fr grid-flow-col gap-1"
		>
			{segments.map((segment) => (
				<Side key={segment.value} segment={segment} track={track} />
			))}
		</RadioGroup>
	);
}

/** One side: its icon and label in a pill, grey once picked. */
function Side<Value extends string>({
	segment,
	track,
}: {
	segment: Segment<Value>;
	track: string;
}) {
	return (
		<Radio.Root
			value={segment.value}
			data-track={`${track}-${segment.value}`}
			className="flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-pill bg-control px-2.5 text-button-md text-body shadow-select transition-[background-color,box-shadow,color] duration-150 hover:text-ink hover:shadow-select-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link data-checked:bg-tab-active data-checked:text-ink data-checked:shadow-none"
		>
			<segment.icon className="size-3.5" aria-hidden />
			{segment.label}
		</Radio.Root>
	);
}
