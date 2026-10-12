import type { Locale } from "@xhire/common";
import { chosenLocation, locationLabel, models, skillLabel } from "@xhire/db/worker";
import { getLocale, getTranslations } from "next-intl/server";

import { requireCandidate } from "@/auth/candidate";
import type { Option } from "@/components/common/select";
import { Navbar } from "@/components/navbar";
import { Openings } from "@/components/openings/list";
import {
	type ChosenFilters,
	parseFilters,
	type SearchParams,
	toFilters,
} from "@/components/openings/query";
import { toLocale } from "@/i18n/config";
import { listOpenings } from "@/server/openings";

/**
 * Every job open to candidates, from every company, latest published first, a page at a time,
 * narrowed by the filters in the URL (see openings/query.ts). Each leads to its public page,
 * where the candidate applies.
 */
export default async function OpeningsPage({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	await requireCandidate();
	const t = await getTranslations("openings");
	const chosen = await nameChosen({
		params: await searchParams,
		locale: toLocale(await getLocale()),
	});
	const first = await listOpenings({ from: null, filters: toFilters(chosen) });

	return (
		<>
			<Navbar crumbs={[{ label: t("title") }]} />
			<section className="mx-auto flex max-w-5xl flex-col gap-6 px-8 py-8">
				<h1 className="text-heading-lg text-ink">{t("title")}</h1>
				<Openings initial={first} chosen={chosen} />
			</section>
		</>
	);
}

/**
 * The URL's filters, with the places and skills named in the page's language for their fields.
 * An id that names none of ours (a stale link, say) is dropped, and filters nothing.
 */
async function nameChosen({
	params,
	locale,
}: {
	params: SearchParams;
	locale: Locale;
}): Promise<ChosenFilters> {
	const { locationIds, skillIds, ...rest } = parseFilters(params);
	const [places, skills] = await Promise.all([
		Promise.all(locationIds.map((id) => placeOption(id, locale))),
		Promise.all(skillIds.map((id) => skillOption(id, locale))),
	]);
	return {
		...rest,
		places: places.filter((place) => place !== null),
		skills: skills.filter((skill) => skill !== null),
	};
}

async function placeOption(id: string, locale: Locale): Promise<Option | null> {
	const place = await models.locations.get(null, id);
	if (place === null) return null;
	return { value: place.id, label: locationLabel(chosenLocation(place), locale) };
}

async function skillOption(id: string, locale: Locale): Promise<Option | null> {
	const skill = await models.skills.get(null, id);
	if (skill === null) return null;
	return { value: skill.id, label: skillLabel(skill, locale) };
}
