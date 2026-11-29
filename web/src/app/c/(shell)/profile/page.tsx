import { chosenLocation, models } from "@xhire/db/worker";
import { getLocale, getTranslations } from "next-intl/server";

import { readCandidate } from "@/auth/candidate";
import { CvList, ProfileEditor } from "@/components/candidates/editor";
import { buildProfileForm } from "@/components/candidates/schema";
import { SignUpPrompt } from "@/components/candidates/signup";
import { Navbar } from "@/components/navbar";
import { Settings } from "@/components/settings";
import { toLocale } from "@/i18n/config";

/**
 * The candidate's profile, as every job they apply to sees it, laid out as Linear's account
 * profile (components/settings.tsx): who they are, their experience and skills, their links,
 * then their CVs, each a section of rows. Made at onboarding, kept up to date here. The
 * platform's language and theme are in settings; their account (email, password) is in the
 * user menu. A signed-out visitor is asked to create an account instead.
 */
export default async function ProfilePage() {
	const reader = await readCandidate();
	const t = await getTranslations("profile");
	/** A signed-out visitor is asked to create an account. */
	if (reader === null)
		return (
			<div className="flex min-h-full shrink-0 flex-col">
				<Navbar crumbs={[{ label: t("title") }]} />
				<SignUpPrompt title={t("title")} intro={t("signUp")} page="cProfile" />
			</div>
		);
	const userId = reader.userId;
	/** Everything the profile shows, read at once: their name, photo, skills and CVs. */
	const [identity, photo, skills, cvs] = await Promise.all([
		models.users.readName(userId),
		models.users.readPhoto(userId),
		models.candidates.skills(userId),
		models.cvs.list(userId),
	]);
	/** Where they live, which is always one of our places: one gone from the list is a bug. */
	const place = await models.locations.get(null, reader.profile.locationId);
	if (place === null) throw new Error(`The place of ${userId} is not on our list`);

	/** The form as they left it, its place named in the page's language. */
	const defaults = buildProfileForm({
		identity,
		candidate: reader.profile,
		place: chosenLocation(place),
		skills,
		locale: toLocale(await getLocale()),
	});

	return (
		<Settings title={t("title")}>
			<ProfileEditor defaults={defaults} photo={photo} />
			<CvList cvs={cvs} />
		</Settings>
	);
}
