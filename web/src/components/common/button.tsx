import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import type { ComponentProps } from "react";

// DESIGN.md's buttons. The size picks the shape, so the two never mix within one context:
//   lg — the marketing pill (button-primary / button-secondary): landing and public pages.
//   md — the 6px app button (button-primary-sm / button-ghost-sm): dashboard and nav.
//   icon — a square app button holding only an icon; give it an aria-label.
// The variant picks the fill: primary is ink, secondary the elevated surface with a hairline,
// ghost no fill until hovered (toolbars, panel controls).
export const buttonVariants = cva(
	"inline-flex items-center justify-center gap-2 whitespace-nowrap transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link disabled:pointer-events-none disabled:opacity-50",
	{
		variants: {
			variant: {
				primary: "bg-primary text-on-primary",
				secondary: "border border-hairline bg-canvas-elevated text-ink",
				ghost:
					"text-body hover:bg-hairline-soft hover:text-ink aria-pressed:bg-hairline-soft aria-pressed:text-ink",
			},
			size: {
				lg: "h-11 rounded-pill px-3.5 text-button-lg",
				md: "h-8 rounded-sm px-2.5 text-button-md",
				icon: "size-8 rounded-sm",
			},
		},
		defaultVariants: { variant: "primary", size: "md" },
	},
);

type ButtonStyle = VariantProps<typeof buttonVariants>;

export function Button({
	variant,
	size,
	className,
	type = "button",
	...props
}: ButtonStyle & ComponentProps<"button">) {
	return <button type={type} className={buttonVariants({ variant, size, className })} {...props} />;
}

// A link styled as a button, for navigation; Button is for actions.
export function ButtonLink({
	variant,
	size,
	className,
	...props
}: ButtonStyle & ComponentProps<typeof Link>) {
	return <Link className={buttonVariants({ variant, size, className })} {...props} />;
}
