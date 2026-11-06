import type { Locale, LocationId, SkillId } from "@xhire/common";
import { chosenLocation, locationLabel, models, skillLabel } from "@xhire/db/worker";
import { getLocale, getTranslations } from "next-intl/server";

import { readCandidate } from "@/auth/candidate";
import type { SearchParams } from "@/components/common/query";
import type { Option } from "@/components/common/select";
import { Navbar } from "@/components/navbar";
import { Openings } from "@/components/openings/list";
import { type ChosenFilters, parseFilters, toFilters } from "@/components/openings/query";
import { toLocale } from "@/i18n/config";
import { listOpenings } from "@/server/openings";

/**
 * Every job open to candidates, from every company, latest published first, a page at a time,
 * narrowed by the filters in the URL (see openings/query.ts), as a Linear list under the navbar
 * (Openings). Each leads to its page, where the candidate applies. Open to anyone: nothing here is
 * personal, and a signed-out visitor browses it beside the same sidebar.
 */
export default async function OpeningsPage({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	await readCandidate();
	const t = await getTranslations("openings");
	const chosen = await nameChosen({
		params: await searchParams,
		locale: toLocale(await getLocale()),
	});
	const first = await listOpenings({ from: null, filters: toFilters(chosen) });

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar crumbs={[{ label: t("title") }]} />
			<Openings initial={first} chosen={chosen} />
		</div>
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

/** A place's option, named in the page's language; null for an id that names none of ours. */
async function placeOption(id: LocationId, locale: Locale): Promise<Option | null> {
	const place = await models.locations.get(null, id);
	if (place === null) return null;
	return { value: place.id, label: locationLabel(chosenLocation(place), locale) };
}

/** A skill's option, named in the page's language; null for an id that names none of ours. */
async function skillOption(id: SkillId, locale: Locale): Promise<Option | null> {
	const skill = await models.skills.get(null, id);
	if (skill === null) return null;
	return { value: skill.id, label: skillLabel(skill, locale) };
}
