import { getTranslations } from "next-intl/server";

import { requireCandidate } from "@/auth/candidate";
import { Navbar } from "@/components/navbar";
import { OpeningList } from "@/components/openings/list";
import { listOpenings } from "@/server/openings";

// Every job open to candidates, from every company, latest published first, a page at a time
// (see OpeningList). Each leads to its public page, where the candidate applies.
export default async function OpeningsPage() {
	await requireCandidate();
	const t = await getTranslations("openings");
	const first = await listOpenings(null);

	return (
		<>
			<Navbar crumbs={[{ label: t("title") }]} />
			<section className="mx-auto flex max-w-5xl flex-col gap-6 px-8 py-8">
				<h1 className="text-heading-lg text-ink">{t("title")}</h1>
				<OpeningList initial={first} />
			</section>
		</>
	);
}
