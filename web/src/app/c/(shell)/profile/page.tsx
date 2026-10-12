import { chosenLocation, models } from "@xhire/db/worker";
import { getLocale, getTranslations } from "next-intl/server";

import { requireCandidate } from "@/auth/candidate";
import { readIdentity } from "@/auth/identity";
import { CvList, ProfileEditor } from "@/components/candidates/editor";
import { toProfileForm } from "@/components/candidates/schema";
import { Navbar } from "@/components/navbar";
import { toLocale } from "@/i18n/config";

/**
 * The candidate's profile, as every job they apply to sees it: who they are, their experience
 * and skills, their links, then their CVs. Made at onboarding, kept up to date here. The
 * platform's language and theme are in settings; their account (email, password) is in the
 * user menu.
 */
export default async function ProfilePage() {
	const { userId } = await requireCandidate();
	const t = await getTranslations("profile");
	const [identity, candidate, skills, cvs] = await Promise.all([
		readIdentity(userId),
		models.candidates.get(userId),
		models.candidates.skills(userId),
		models.cvs.list(userId),
	]);
	// requireCandidate() sends anyone without a profile to onboarding first.
	if (candidate === null) throw new Error(`${userId} has no profile`);
	const place = await models.locations.get(null, candidate.locationId);
	if (place === null) throw new Error(`The place of ${userId} is not on our list`);

	const defaults = toProfileForm({
		identity,
		candidate,
		place: chosenLocation(place),
		skills,
		locale: toLocale(await getLocale()),
	});

	return (
		<>
			<Navbar crumbs={[{ label: t("title") }]} />
			<section className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-8 py-8">
				<h1 className="text-heading-lg text-ink">{t("title")}</h1>
				<ProfileEditor defaults={defaults} />
				<CvList cvs={cvs} />
			</section>
		</>
	);
}
