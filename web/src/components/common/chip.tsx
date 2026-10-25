"use client";

import { cva } from "class-variance-authority";
import { Check, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * A property chip, as Linear sets an issue's status or labels under its title in a dialog: small,
 * edged in a hairline, its icon (or a check, once pressed) before its label. Pressed, it is filled
 * and its text is ink. A row of them is one property's choices (ChipGroup).
 *
 *   [⚿ Secret] [◇ Variable]     [✓ Production] [Staging] [Local]
 */
export function ToggleChip({
	label,
	icon,
	pressed,
	onPress,
	track,
	mono = false,
}: {
	label: string;
	/** Its icon, kept while pressed; without one, a check shows once it is pressed. */
	icon?: LucideIcon;
	pressed: boolean;
	onPress(): void;
	/** Its analytics id (data-track). */
	track: string;
	/** Set in mono, left to right, for a name from code (a workspace). */
	mono?: boolean;
}) {
	return (
		<button
			type="button"
			aria-pressed={pressed}
			data-track={track}
			dir={mono ? "ltr" : undefined}
			onClick={onPress}
			className={chipVariants({ mono })}
		>
			<Mark icon={icon} pressed={pressed} />
			{label}
		</button>
	);
}

/**
 * The chip's look: 24 px high, hairline-edged, grey until pressed, then filled with ink text.
 *   chipVariants() → a chip;  chipVariants({ mono: true }) → its label in mono
 */
const chipVariants = cva(
	"flex h-6 shrink-0 items-center gap-1.5 rounded-pill border border-hairline px-2 text-label-sm text-mute transition-colors hover:bg-hairline-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-link aria-pressed:border-transparent aria-pressed:bg-hairline aria-pressed:text-ink",
	{
		variants: { mono: { true: "font-mono", false: "" } },
		defaultVariants: { mono: false },
	},
);

/** The chip's icon; without one, a check while pressed, else nothing. */
function Mark({ icon: Icon, pressed }: { icon: LucideIcon | undefined; pressed: boolean }) {
	if (Icon !== undefined) return <Icon className="size-3.5" aria-hidden />;
	if (!pressed) return null;
	return <Check className="size-3.5" aria-hidden />;
}

/** One property's chips, side by side, named for screen readers. */
export function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset's legend would show; the chips are named by the group.
		<div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
			{children}
		</div>
	);
}
