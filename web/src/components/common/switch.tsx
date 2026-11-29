"use client";

/** Linear's on/off switch (Switch). */
import { Switch as Base } from "@base-ui/react/switch";

/**
 * An on/off switch, as Linear's (DESIGN.md §7, Switch; measured from its preferences): a 30×20
 * pill, Linear's grey while off and our primary once on (black, white in dark mode), with a 14px
 * knob in the colour on it 3px in from its edges. Base UI makes it a switch to the keyboard and to
 * screen readers; its label is the text it sits beside, by id, or `aria-label`.
 *
 *   off  ( ●     )      on  (     ● )      pressed  ( ━━●   ) widening toward the middle
 *
 * It moves as Linear's does:
 *   hover   → the track a tenth brighter, over 150ms (DESIGN.md's hovers);
 *   press   → the knob widens 2px toward the middle (14 → 16px) while held, over 100ms;
 *   flip    → the knob slides to the other end over 100ms, decelerating, and the track's colour
 *             crossfades over 150ms. Still under reduced motion.
 *
 * Where the knob sits, from its start edge (it is 14px, in a 30px track, 3px from either end):
 *   off → 0;  on → 30 − 3 − 14 − 3 = 10px (translate-x-2.5);
 *   pressed while on → 10 − 2 = 8px (translate-x-2), as it widens toward the middle by 2px.
 * In Arabic the track runs from the right, so it slides the other way.
 */
export function Switch({
	id,
	checked,
	onChange,
	track,
	"aria-label": label,
}: {
	/** Its id, for the text beside it to label it by. */
	id?: string;
	/** Whether it is on. */
	checked: boolean;
	/** Told it was flipped, and to which. */
	onChange(checked: boolean): void;
	/** The stable id analytics reports a flip under, as data-track. */
	track: string;
	/** What it turns on, for screen readers, when no text beside it says so. */
	"aria-label"?: string;
}) {
	return (
		<Base.Root
			id={id}
			checked={checked}
			onCheckedChange={onChange}
			aria-label={label}
			data-track={track}
			className="group relative inline-flex h-5 w-7.5 shrink-0 cursor-pointer items-center rounded-pill bg-switch-off ps-0.75 transition-[background-color,filter] duration-150 ease-out hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link motion-reduce:transition-none data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:opacity-50"
		>
			<Base.Thumb className="h-3.5 w-3.5 rounded-pill bg-on-primary transition-[translate,width] duration-100 ease-out group-active:w-4 motion-reduce:transition-none data-checked:translate-x-2.5 group-active:data-checked:translate-x-2 rtl:data-checked:-translate-x-2.5 rtl:group-active:data-checked:-translate-x-2" />
		</Base.Root>
	);
}
