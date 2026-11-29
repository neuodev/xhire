import { route } from "@xhire/common";
import Link from "next/link";
import type { ReactNode } from "react";

import { Logo } from "@/components/logo";

/** The page every auth screen sits on (AuthScreen). */

/**
 * The page sign-in, sign-up, onboarding and New company lay their card on (AuthCard): the panel's
 * surface, the logo leading home at the top, the card under it, all in the middle of the screen.
 */
export function AuthScreen({
	children,
}: {
	/** The screen's card (AuthCard). */
	children: ReactNode;
}) {
	return (
		<main className="relative flex min-h-dvh flex-col items-center justify-center gap-6 bg-panel px-6 py-12">
			<Link href={route("home")} data-track="home">
				<Logo className="text-lg" />
			</Link>
			{children}
		</main>
	);
}
