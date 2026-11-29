import type { ReactNode } from "react";

import { AuthScreen } from "@/components/auth/screen";

/** A recruiter setting up, outside their sidebar: onboarding, and New company. */
export default function SetupLayout({
	children,
}: {
	/** The page: onboarding, or New company. */
	children: ReactNode;
}) {
	return <AuthScreen>{children}</AuthScreen>;
}
