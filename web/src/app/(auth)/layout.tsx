import type { ReactNode } from "react";

import { AuthScreen } from "@/components/auth/screen";

/** Sign-in and sign-up: their card under the logo. */
export default function AuthLayout({ children }: { children: ReactNode }) {
	return <AuthScreen>{children}</AuthScreen>;
}
