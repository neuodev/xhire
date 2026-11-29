/** DESIGN.md's buttons: Button for actions, ButtonLink for navigation, in shared variants. */
import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import type { ComponentProps } from "react";

import { Spinner } from "@/components/common/spinner";

/** A filled button's hover: it fades to 90%, so its fill reads as pressed. */
const FADE = "transition-opacity hover:opacity-90";

/**
 * DESIGN.md's buttons, every one fully rounded. The size picks the scale, the app's sizes
 * Linear's exactly (DESIGN.md §7, Buttons):
 *   lg:      the marketing pill, 44px (button-primary / button-secondary): landing and hero CTAs.
 *   md:      the app button, 28px high, its label inset 10px, 12px at weight 500: dashboard, nav
 *            and cards.
 *   sm:      the page header's (navbar.tsx), as Linear's view headers: 24px high, its label inset
 *            8px, its icon 14px and 6px from it, so the header's actions sit lighter than the page.
 *   icon:    a circular button holding only an icon, 28 × 28 around its 16px icon; give it an
 *            aria-label.
 *   icon-sm: the same, smaller (24 × 24): inline controls, e.g. an input's steppers.
 *   icon-lg: the same, larger (48px): a call's controls.
 * The variant picks the fill: primary is ink, secondary Linear's control surface edged by a 0.5px
 * ring, which strengthens while hovered (DESIGN.md §7: no solid border), ghost no fill until
 * hovered, then Linear's ghost-hover, a step above the page, a card and a dialog alike, its text
 * brightening (toolbars, panel controls, a dialog's ×), danger the error red (leaving a call, a
 * muted microphone).
 */
export const buttonVariants = cva(
	"inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link disabled:pointer-events-none disabled:not-aria-busy:opacity-50",
	{
		variants: {
			variant: {
				primary: `bg-primary text-on-primary ${FADE}`,
				secondary: "bg-control text-ink shadow-select transition-shadow hover:shadow-select-hover",
				ghost:
					"text-body transition-colors hover:bg-ghost-hover hover:text-ink aria-pressed:bg-ghost-hover aria-pressed:text-ink",
				danger: `bg-error text-on-primary ${FADE}`,
			},
			size: {
				lg: "h-11 px-3.5 text-button-lg",
				md: "h-7 px-2.5 text-button-md",
				sm: "h-6 gap-1.5 px-2 text-button-md [&_svg]:size-3.5",
				icon: "size-7",
				"icon-sm": "size-6",
				"icon-lg": "size-12",
			},
		},
		defaultVariants: { variant: "primary", size: "md" },
	},
);

/** A button's or a link's look (buttonVariants), and its analytics id. */
type ButtonStyle = VariantProps<typeof buttonVariants> & {
	/** The stable id analytics reports a click under (join-waitlist), as data-track. */
	track?: string;
};

/**
 * `busy` is for a button whose action is under way (a form submitting): it spins a loader before
 * its label and is disabled until the action is done, so it is not pressed twice. It keeps its full
 * strength, so it reads as working rather than unavailable.
 */
export function Button({
	variant,
	size,
	className,
	track,
	type = "button",
	busy = false,
	disabled,
	children,
	...props
}: ButtonStyle &
	ComponentProps<"button"> & {
		/** Whether its action is under way: it spins and is disabled; false when not given. */
		busy?: boolean;
	}) {
	return (
		<button
			type={type}
			data-track={track}
			className={buttonVariants({ variant, size, className })}
			disabled={busy || disabled}
			aria-busy={busy}
			{...props}
		>
			<BusySpinner show={busy} />
			{children}
		</button>
	);
}

/** The spinner a busy button shows before its label (common/spinner.tsx); nothing while idle. */
function BusySpinner({
	show,
}: {
	/** Whether the button is busy. */
	show: boolean;
}) {
	if (!show) return null;
	return <Spinner className="size-4 shrink-0" />;
}

/** A link styled as a button, for navigation; Button is for actions. */
export function ButtonLink({
	variant,
	size,
	className,
	track,
	...props
}: ButtonStyle & ComponentProps<typeof Link>) {
	return (
		<Link data-track={track} className={buttonVariants({ variant, size, className })} {...props} />
	);
}
