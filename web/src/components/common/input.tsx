import { cva } from "class-variance-authority";
import type { ComponentProps } from "react";

import { SaveMark, textSide } from "@/components/common/saving";

/**
 * DESIGN.md's text-input: elevated surface, hairline border, 6px radius. Shared by every
 * control drawn as one (inputs, the select's trigger). Its look:
 *   field: the input, edged, as a form shows it;
 *   property: a value in a list of properties, as Linear shows an issue's: no edge or fill until
 *     hovered, so the list reads as text that happens to be editable;
 *   pill: the field fully rounded, for a form beside the large pill buttons (/join's); its 16px
 *     text also keeps iOS from zooming in on focus.
 */
export const control = cva(
	"w-full border text-ink placeholder:text-faint focus-visible:outline-2 focus-visible:outline-link aria-invalid:border-error disabled:opacity-50",
	{
		variants: {
			look: {
				field: "rounded-sm border-hairline bg-canvas-elevated px-3 text-body-md",
				property:
					"rounded-sm border-transparent bg-transparent px-2 text-body-md hover:bg-ghost-hover",
				pill: "rounded-pill border-hairline bg-canvas-elevated px-4 text-body-lg",
			},
		},
		defaultVariants: { look: "field" },
	},
);

/** How a control draws itself (see control). */
export type ControlLook = "field" | "property" | "pill";

/** An input's height in each look: a pill is as tall as the large button (44px), the rest 36px. */
const HEIGHT: Record<ControlLook, string> = { field: "h-9", property: "h-9", pill: "h-11" };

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

/** Room at the end of an input for its saving spinner, when it has one. */
export function roomForSpinner(saving: boolean | undefined): string | null {
	if (saving === undefined) return null;
	return "pe-9";
}
