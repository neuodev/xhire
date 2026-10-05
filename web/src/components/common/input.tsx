import { cva } from "class-variance-authority";
import type { ComponentProps } from "react";

// DESIGN.md's text-input: elevated surface, hairline border, 6px radius. Shared by every
// control drawn as one (inputs, text areas, the select's trigger).
export const control = cva(
	"w-full rounded-sm border border-hairline bg-canvas-elevated px-3 text-body-md text-ink placeholder:text-faint focus-visible:outline-2 focus-visible:outline-link aria-invalid:border-error disabled:opacity-50",
);

// Typed text takes its direction from what is typed (dir="auto"), so Arabic and English both
// read right. An empty field follows the page instead: "auto" with no text resolves to
// left-to-right, which would push an Arabic placeholder to the wrong side.
export function textDirection(value: ComponentProps<"input">["value"]): "auto" | undefined {
	if (value === undefined || value === "") return undefined;
	return "auto";
}

export function Input({ className, ...props }: ComponentProps<"input">) {
	return (
		<input
			dir={textDirection(props.value)}
			className={control({ className: ["h-9", className] })}
			{...props}
		/>
	);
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
