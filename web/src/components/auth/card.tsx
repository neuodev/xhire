import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import type { ReactNode } from "react";

/** The frame of every auth screen (AuthCard), the line under it (AuthFoot) and its links. */

/**
 * A screen under the layout's logo, as sign-in, sign-up and onboarding draw theirs: its title and
 * the line under it when there is one, a card of Linear's holding the form (DESIGN.md §7), then
 * what goes under it, such as a link to sign in instead.
 *
 *          Create an account
 *   ╭──────────────────────────╮
 *   │ …the form…               │
 *   ╰──────────────────────────╯
 *     Have an account? Sign in
 */
export function AuthCard({
	title,
	description,
	foot,
	children,
}: {
	/** The screen's title, over the card. */
	title: string;
	/** The line under the title; none for a screen without one. */
	description?: string;
	/** What goes under the card, such as AuthFoot's link to the other page. */
	foot?: ReactNode;
	/** The form the card holds. */
	children: ReactNode;
}) {
	return (
		<div className="flex w-full max-w-[360px] flex-col items-center gap-4">
			<header className="flex max-w-full flex-col gap-1 text-center">
				<h1 className="text-title text-ink">{title}</h1>
				<Description text={description} />
			</header>
			<div className="w-full rounded-[10px] bg-card p-4 shadow-card">{children}</div>
			{foot}
		</div>
	);
}

/**
 * The line under the title, in grey, broken anywhere when one word is wider than the card (a
 * long email); nothing for a screen without one.
 */
function Description({
	text,
}: {
	/** The line; none for a screen without one. */
	text: string | undefined;
}) {
	if (text === undefined) return null;
	return <p className="text-menu text-tertiary wrap-anywhere">{text}</p>;
}

/** Under the card, a line and its link to the other page: "No account? Create one". */
export function AuthFoot({
	text,
	children,
}: {
	/** The line before the link: "No account?". */
	text: string;
	/** The link (AuthLink). */
	children: ReactNode;
}) {
	return (
		<p className="flex gap-1.5 text-menu text-tertiary">
			<span>{text}</span>
			{children}
		</p>
	);
}

/**
 * A link's look, by where it sits: under the card, or at the end of a field's label row, in grey so
 * it does not compete with the label ("Forgot password?").
 */
const authLink = cva("shrink-0 text-menu underline-offset-3 hover:underline", {
	variants: {
		place: {
			foot: "font-medium text-ink",
			label: "ms-auto text-tertiary hover:text-ink",
		},
	},
	defaultVariants: { place: "foot" },
});

/** A link between the auth pages: under the card, or a toast's action. */
export function AuthLink({
	href,
	track,
	children,
}: {
	/** The page it opens. */
	href: string;
	/** Its analytics id (data-track). */
	track: string;
	/** Its words. */
	children: string;
}) {
	return (
		<Link href={href} data-track={track} className={authLink()}>
			{children}
		</Link>
	);
}

/** A step of the same page, drawn as a link: Forgot password?, or back to sign in. */
export function AuthButton({
	place,
	track,
	onClick,
	children,
}: VariantProps<typeof authLink> & {
	/** Its analytics id (data-track). */
	track: string;
	/** Takes the step. */
	onClick(): void;
	/** Its words. */
	children: string;
}) {
	return (
		<button type="button" data-track={track} onClick={onClick} className={authLink({ place })}>
			{children}
		</button>
	);
}
