import { route } from "@xhire/common";
import Link from "next/link";
import type { ReactNode } from "react";

import { Logo } from "@/components/logo";

/** Sign-in and sign-up: their card under the logo, which leads home, as onboarding lays out. */
export default function AuthLayout({ children }: { children: ReactNode }) {
	return (
		<main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-panel px-6 py-12">
			<Link href={route("home")} data-track="home">
				<Logo className="text-lg" />
			</Link>
			{children}
		</main>
	);
}
