"use client";

import { Switch as Base } from "@base-ui/react/switch";

/**
 * An on/off switch: a pill whose knob slides to the end and turns the track ink when on. Base UI
 * makes it a switch to the keyboard and to screen readers; its label is the text it sits beside,
 * by id, or `aria-label`.
 */
export function Switch({
	id,
	checked,
	onChange,
	track,
	"aria-label": label,
}: {
	id?: string;
	checked: boolean;
	onChange(checked: boolean): void;
	/** The stable id analytics reports a flip under, as data-track. */
	track: string;
	"aria-label"?: string;
}) {
	return (
		<Base.Root
			id={id}
			checked={checked}
			onCheckedChange={onChange}
			aria-label={label}
			data-track={track}
			className="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-pill bg-hairline transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link data-checked:bg-ink"
		>
			<Base.Thumb className="ms-0.5 size-4 rounded-full bg-canvas-elevated shadow-whisper transition-transform data-checked:translate-x-4 rtl:data-checked:-translate-x-4" />
		</Base.Root>
	);
}
