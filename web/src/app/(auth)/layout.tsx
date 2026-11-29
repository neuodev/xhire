import type { ReactNode } from "react";

import { AuthScreen } from "@/components/auth/screen";

/** Sign-in and sign-up, and resetting a password: their card under the logo. */
export default function AuthLayout({
	children,
}: {
	/** The page: sign-in, sign-up, its Google type question, or resetting a password. */
	children: ReactNode;
}) {
	return <AuthScreen>{children}</AuthScreen>;
}
