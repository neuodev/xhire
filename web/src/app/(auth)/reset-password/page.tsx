import { redirect } from "next/navigation";

import { findLanding, readBack } from "@/auth/back";
import { savePassword } from "@/auth/reset";
import { canReset, protect } from "@/auth/session";
import { NewPassword } from "@/components/auth/reset";

/**
 * A forgotten password's new one, once sign-in's reset code signed the browser in; then back to
 * the page they asked for (?redirectUrl=<path>, auth/back.ts). A session with no live reset grant
 * (not a reset code's, past its 10 minutes, or used) goes straight there, as it may not set one
 * (canReset).
 */
export default async function ResetPasswordPage({
	searchParams,
}: {
	/** The page's query: where to go once the password is set (?redirectUrl=/r/jobs). */
	searchParams: Promise<{ redirectUrl?: string | string[] }>;
}) {
	const signedIn = await protect();
	const back = readBack((await searchParams).redirectUrl);
	if (!canReset(signedIn.session)) redirect(findLanding({ type: signedIn.user.type, back }));
	return <NewPassword back={back} save={savePassword} />;
}
