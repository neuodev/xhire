import { chosenLocation, models } from "@xhire/db";
import { getLocale } from "next-intl/server";

import { requireCandidate } from "@/auth/candidate";
import { toProfileForm } from "@/components/candidates/schema";
import { CvSettings, ProfileSettings } from "@/components/candidates/settings";
import { Preferences } from "@/components/preferences";
import { Settings } from "@/components/settings";
import { toLocale } from "@/i18n/config";

// The candidate's settings: the platform's language and theme, then their profile and CVs, as
// they made them at onboarding, to keep up to date. Their account (email, password) is in the
// user menu.
export default async function SettingsPage() {
	const { userId } = await requireCandidate();
	const [candidate, cvs] = await Promise.all([
		models.candidates.get(userId),
		models.cvs.list(userId),
	]);
	// requireCandidate() sends anyone without a profile to onboarding first.
	if (candidate === null) throw new Error(`${userId} has no profile`);
	const place = await models.locations.get(null, candidate.locationId);
	if (place === null) throw new Error(`The place of ${userId} is not on our list`);

	const defaults = toProfileForm({
		candidate,
		place: chosenLocation(place),
		locale: toLocale(await getLocale()),
	});

	return (
		<Settings>
			<Preferences />
			<ProfileSettings defaults={defaults} />
			<CvSettings cvs={cvs} />
		</Settings>
	);
}
