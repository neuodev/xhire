import { OrganizationList } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { route } from "@xhire/common";
import { getTranslations } from "next-intl/server";

import { Logo } from "@/components/logo";

// Where a signed-in user without an active organization lands: create their company's
// workspace, pick one they belong to, or accept an invitation. Signed-out visitors go to
// sign-in.
export default async function OnboardingPage() {
	await auth.protect();
	const t = await getTranslations("onboarding");

	return (
		<main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
			<Logo className="text-2xl" />
			<div className="flex max-w-md flex-col gap-2 text-center">
				<h1 className="text-2xl font-semibold">{t("title")}</h1>
				<p className="text-neutral-600">{t("description")}</p>
			</div>
			<OrganizationList
				hidePersonal
				afterCreateOrganizationUrl={route("rJobs")}
				afterSelectOrganizationUrl={route("rJobs")}
			/>
		</main>
	);
}
