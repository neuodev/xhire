import { cva } from "class-variance-authority";
import type { ComponentProps } from "react";

import { SavingSpinner, textSide } from "@/components/common/saving";

/**
 * DESIGN.md's text-input: elevated surface, hairline border, 6px radius. Shared by every
 * control drawn as one (inputs, text areas, the select's trigger). Its look:
 *   field: the input, edged, as a form shows it;
 *   property: a value in a list of properties, as Linear shows an issue's: no edge or fill until
 *     hovered, so the list reads as text that happens to be editable.
 */
export const control = cva(
	"w-full rounded-sm border text-body-md text-ink placeholder:text-faint focus-visible:outline-2 focus-visible:outline-link aria-invalid:border-error disabled:opacity-50",
	{
		variants: {
			look: {
				field: "border-hairline bg-canvas-elevated px-3",
				property: "border-transparent bg-transparent px-2 hover:bg-hairline-soft",
			},
		},
		defaultVariants: { look: "field" },
	},
);

/** How a control draws itself (see control). */
export type ControlLook = "field" | "property";

/**
 * Typed text takes its direction from what is typed (dir="auto"), so Arabic and English both
 * read right. An empty field follows the page instead: "auto" with no text resolves to
 * left-to-right, which would push an Arabic placeholder to the wrong side.
 */
export function textDirection(value: ComponentProps<"input">["value"]): "auto" | undefined {
	if (value === undefined || value === "") return undefined;
	return "auto";
}

type InputProps = ComponentProps<"input"> & {
	/**
	 * For an input whose value saves itself: true shows a spinner at the end of its text while it
	 * saves. Left out, the input has no room for one.
	 */
	saving?: boolean;
};

export function Input({ className, saving, ...props }: InputProps) {
	const input = (
		<input
			dir={textDirection(props.value)}
			className={control({ className: ["h-9", roomForSpinner(saving), className] })}
			{...props}
		/>
	);
	if (saving === undefined) return input;
	return (
		<span className="relative block" dir={textSide(props.dir, props.value)}>
			{input}
			<SavingSpinner show={saving} />
		</span>
	);
}

/** Room at the end of an input for its saving spinner, when it has one. */
export function roomForSpinner(saving: boolean | undefined): string | null {
	if (saving === undefined) return null;
	return "pe-9";
}

export function TextArea({ className, ...props }: ComponentProps<"textarea">) {
	return (
		<textarea
			dir={textDirection(props.value)}
			className={control({ className: ["py-2", className] })}
			{...props}
		/>
	);
}
