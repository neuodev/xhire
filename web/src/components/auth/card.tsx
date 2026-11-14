import Link from "next/link";
import type { ReactNode } from "react";

/**
 * A sign-up or sign-in screen under the layout's logo: its title, a card of Linear's holding the
 * form (DESIGN.md §7, as the company's form at onboarding), then what goes under it, such as a
 * link to sign in instead.
 *
 *          Create an account
 *   ╭──────────────────────────╮
 *   │ …the form…               │
 *   ╰──────────────────────────╯
 *     Have an account? Sign in
 */
export function AuthCard({
	title,
	foot,
	children,
}: {
	title: string;
	foot?: ReactNode;
	children: ReactNode;
}) {
	return (
		<div className="flex w-full max-w-[360px] flex-col items-center gap-4">
			<h1 className="text-center text-title text-ink">{title}</h1>
			<div className="w-full rounded-[10px] bg-card p-4 shadow-card">{children}</div>
			{foot}
		</div>
	);
}

/** Under the card, a line and its link to the other page: "No account? Create one". */
export function AuthFoot({ text, children }: { text: string; children: ReactNode }) {
	return (
		<p className="flex gap-1.5 text-menu text-tertiary">
			<span>{text}</span>
			{children}
		</p>
	);
}

/** A link between the auth pages: under the card, or a toast's action. */
export function AuthLink({
	href,
	track,
	children,
}: {
	href: string;
	track: string;
	children: string;
}) {
	return (
		<Link
			href={href}
			data-track={track}
			className="shrink-0 text-menu font-medium text-ink underline-offset-3 hover:underline"
		>
			{children}
		</Link>
	);
}
