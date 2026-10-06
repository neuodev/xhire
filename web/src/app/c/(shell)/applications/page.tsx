import { route } from "@xhire/common";
import { getTranslations } from "next-intl/server";

import { requireCandidate } from "@/auth/candidate";
import { ButtonLink } from "@/components/common/button";
import { Navbar } from "@/components/navbar";

// The jobs the candidate applied to. Applying is not built yet, so for now the page says there
// are none and leads to the jobs open to them.
export default async function ApplicationsPage() {
	await requireCandidate();
	const t = await getTranslations("applications");

	return (
		<>
			<Navbar crumbs={[{ label: t("title") }]} />
			<section className="mx-auto flex max-w-5xl flex-col gap-6 px-8 py-8">
				<h1 className="text-heading-lg text-ink">{t("title")}</h1>
				<div className="flex flex-col items-start gap-4 rounded-md border border-hairline bg-canvas-elevated p-6">
					<p className="text-body-lg text-body">{t("empty")}</p>
					<ButtonLink href={route("cJobs")}>{t("browse")}</ButtonLink>
				</div>
			</section>
		</>
	);
}
