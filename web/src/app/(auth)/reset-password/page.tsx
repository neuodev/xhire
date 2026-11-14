import { redirect } from "next/navigation";

import { findLanding, readBack } from "@/auth/back";
import { savePassword } from "@/auth/reset";
import { isRecentSignIn, protect } from "@/auth/session";
import { NewPassword } from "@/components/auth/reset";

/**
 * A forgotten password's new one, once sign-in's reset code signed the browser in; then back to
 * the page they asked for (?redirectUrl=<path>, auth/back.ts). A session the code did not just
 * start goes straight there, as it may not set one (isRecentSignIn).
 */
export default async function ResetPasswordPage({
	searchParams,
}: {
	searchParams: Promise<{ redirectUrl?: string | string[] }>;
}) {
	const signedIn = await protect();
	const back = readBack((await searchParams).redirectUrl);
	if (!isRecentSignIn(signedIn.session)) redirect(findLanding({ type: signedIn.user.type, back }));
	return <NewPassword back={back} save={savePassword} />;
}
