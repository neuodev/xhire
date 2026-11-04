import { cva, cx } from "class-variance-authority";
import type { ComponentProps } from "react";

import { SaveMark, textSide } from "@/components/common/saving";

/**
 * DESIGN.md's text-input, shared by every control drawn as one. Its look:
 *   field: the input as a form shows it (DESIGN.md §7, Text input): on the raised surface a card
 *     has, so it reads by its 0.5px edge rather than a fill, 8px radius and 13px text;
 *   property: a value in a list of properties, as Linear shows an issue's: no edge or fill until
 *     hovered, so the list reads as text that happens to be editable;
 *   pill: the field fully rounded, for a form beside the large pill buttons (/join's); its 16px
 *     text also keeps iOS from zooming in on focus.
 */
export const control = cva(
	"w-full text-ink placeholder:text-faint focus-visible:outline-2 focus-visible:outline-link aria-invalid:border-error disabled:opacity-50",
	{
		variants: {
			look: {
				field: "rounded-[8px] border-[0.5px] border-input-edge bg-raised px-3 text-menu",
				property:
					"rounded-sm border border-transparent bg-transparent px-2 text-body-md hover:bg-ghost-hover",
				pill: "rounded-pill border border-hairline bg-canvas-elevated px-4 text-body-lg",
			},
		},
		defaultVariants: { look: "field" },
	},
);

/** How a control draws itself (see control). */
export type ControlLook = "field" | "property" | "pill";

/**
 * An input's height in each look: a field is DESIGN.md's 32px, a property 36px, and a pill as tall as
 * the large button (44px).
 */
const HEIGHT: Record<ControlLook, string> = { field: "h-8", property: "h-9", pill: "h-11" };

/**
 * Typed text takes its direction from what is typed (dir="auto"), so Arabic and English both
 * read right. An empty field follows the page instead: "auto" with no text resolves to
 * left-to-right, which would push an Arabic placeholder to the wrong side.
 */
export function textDirection(value: ComponentProps<"input">["value"]): "auto" | undefined {
	if (value === undefined || value === "") return undefined;
	return "auto";
}

/** An input's own props, its look, and whether its value is saving or has just saved. */
type InputProps = ComponentProps<"input"> & {
	/** How it draws itself (see control); a field by default. */
	look?: ControlLook;
	/**
	 * For an input whose value saves itself: true shows a spinner at the end of its text while it
	 * saves. Left out, the input has no room for its mark (SaveMark).
	 */
	saving?: boolean;
	/** For an input whose value saves itself: true shows a check there once it has just saved. */
	saved?: boolean;
};

/**
 * A text input in DESIGN.md's field, in its own text's direction, its save's mark at its end: a
 * spinner while it saves, a check once it has (SaveMark).
 */
export function Input({ className, look = "field", saving, saved, ...props }: InputProps) {
	const input = (
		<input
			dir={textDirection(props.value)}
			className={control({ look, className: [HEIGHT[look], roomForSpinner(saving), className] })}
			{...props}
		/>
	);
	if (saving === undefined) return input;
	return (
		<span className="relative block" dir={textSide(props.dir, props.value)}>
			{input}
			<SaveMark saving={saving} saved={saved === true} />
		</span>
	);
}

/**
 * A field's text after a part that never changes, inside the one control, always left to right, as
 * a web address is: [github.com/ ahmed-ali]. A label, so a click on the fixed part writes in the
 * field too. Its save's mark, as Input's, at its end.
 */
export function PrefixedInput({
	prefix,
	saving,
	saved,
	...props
}: Omit<ComponentProps<"input">, "className" | "dir"> & {
	prefix: string;
	saving?: boolean;
	saved?: boolean;
}) {
	return (
		<label
			dir="ltr"
			className={control({
				className:
					"relative flex h-8 cursor-text items-center gap-0.5 focus-within:outline-2 focus-within:outline-link has-aria-invalid:border-error",
			})}
		>
			<span className="shrink-0 select-none text-mute">{prefix}</span>
			<input
				dir="ltr"
				className={cx(
					"h-full min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-faint",
					roomForSpinner(saving),
				)}
				{...props}
			/>
			<SaveMark saving={saving === true} saved={saved === true} />
		</label>
	);
}

/** Room at the end of an input for its saving spinner, when it has one. */
export function roomForSpinner(saving: boolean | undefined): string | null {
	if (saving === undefined) return null;
	return "pe-9";
}
