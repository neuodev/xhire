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
