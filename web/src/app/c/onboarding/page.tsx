import { route, type UserId } from "@xhire/common";
import { chosenLocation, models } from "@xhire/db/worker";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";

import { findReturn, readBack } from "@/auth/back";
import { requireCandidateAccount } from "@/auth/candidate";
import { OnboardingForm } from "@/components/candidates/onboarding";
import {
	buildNewProfileForm,
	buildProfileForm,
	findOnboardingStep,
	type ProfileForm,
} from "@/components/candidates/schema";
import { Logo } from "@/components/logo";
import { toLocale } from "@/i18n/config";

/**
 * Where a new candidate lands right after signing up: their profile and first CV, before any
 * application, a step at a time, each saved as it is sent. They carry on from the first step not
 * saved yet, so a refresh or a return loses nothing. ?redirectUrl=<path> is the page they signed up
 * from, which they go on to at the end, or the jobs (auth/back.ts). A candidate who already
 * finished goes straight there.
 */
export default async function CandidateOnboardingPage({
	searchParams,
}: {
	/** The page's query: where they signed up from (?redirectUrl=/c/jobs/so6qEt0). */
	searchParams: Promise<{ redirectUrl?: string | string[] }>;
}) {
	const { userId } = await requireCandidateAccount();
	/** Where they go at the end: the page they signed up from, or the jobs; at once, once done. */
	const next = findReturn({
		type: "candidate",
		back: readBack((await searchParams).redirectUrl),
	});
	const onboarded = await models.candidates.getOnboarded(userId);
	if (onboarded !== null) redirect(next);

	/** What is saved so far, which decides the step they carry on from, and their photo. */
	const [candidate, skills, photo] = await Promise.all([
		models.candidates.get(userId),
		models.candidates.skills(userId),
		models.users.readPhoto(userId),
	]);

	return (
		<main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-panel py-12">
			<Link href={route("home")} data-track="home">
				<Logo className="text-lg" />
			</Link>
			<OnboardingForm
				next={next}
				defaults={await readDefaults(userId)}
				photo={photo}
				start={findOnboardingStep({ candidate, skills })}
			/>
		</main>
	);
}

/** What the steps start from: what is saved so far, or their name alone. */
async function readDefaults(
	/** The candidate onboarding. */
	userId: UserId,
): Promise<ProfileForm> {
	/** Their name, and their profile and skills; with no profile yet, the form starts from the name. */
	const [identity, candidate, skills] = await Promise.all([
		models.users.readName(userId),
		models.candidates.get(userId),
		models.candidates.skills(userId),
	]);
	if (candidate === null) return buildNewProfileForm(identity);

	/** Where they live, which is always one of our places: one gone from the list is a bug. */
	const place = await models.locations.get(null, candidate.locationId);
	if (place === null) throw new Error(`The place of ${userId} is not on our list`);
	return buildProfileForm({
		identity,
		candidate,
		place: chosenLocation(place),
		skills,
		locale: toLocale(await getLocale()),
	});
}
