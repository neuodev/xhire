import { route } from "@xhire/common";
import Link from "next/link";
import type { ReactNode } from "react";

import { Logo } from "@/components/logo";

/** Sign-in and sign-up: Clerk's card under the logo, which leads home. */
export default function AuthLayout({ children }: { children: ReactNode }) {
	return (
		<main className="flex min-h-dvh flex-col items-center justify-center gap-8 p-6">
			<Link href={route("home")} data-track="home">
				<Logo className="text-2xl" />
			</Link>
			{children}
		</main>
	);
}
