import type { ReactNode } from "react";

import { AuthScreen } from "@/components/auth/screen";

/** A recruiter setting up, outside their sidebar: onboarding, and New company. */
export default function SetupLayout({ children }: { children: ReactNode }) {
	return <AuthScreen>{children}</AuthScreen>;
}
