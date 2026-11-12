import { route, type UserId } from "@xhire/common";
import { JOB_CODE } from "@xhire/db/schemas";
import { chosenLocation, models } from "@xhire/db/worker";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";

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
 * saved yet, so a refresh or a return loses nothing. ?job=<code> is the job they signed up from,
 * which they return to at the end. A candidate who already finished goes straight on.
 */
export default async function CandidateOnboardingPage({
	searchParams,
}: {
	searchParams: Promise<{ job?: string | string[] }>;
}) {
	const { userId } = await requireCandidateAccount();
	const job = readJobCode((await searchParams).job);
	const onboarded = await models.candidates.getOnboarded(userId);
	if (onboarded !== null) redirect(findDestination(job));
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
				job={job}
				defaults={await readDefaults(userId)}
				photo={photo}
				start={findOnboardingStep({ candidate, skills })}
			/>
		</main>
	);
}

/** What the steps start from: what is saved so far, or their name alone. */
async function readDefaults(userId: UserId): Promise<ProfileForm> {
	const [identity, candidate, skills] = await Promise.all([
		models.users.readName(userId),
		models.candidates.get(userId),
		models.candidates.skills(userId),
	]);
	if (candidate === null) return buildNewProfileForm(identity);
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

/** The job code in the query, when it is one; empty otherwise. */
function readJobCode(value: string | string[] | undefined): string {
	if (typeof value !== "string" || !JOB_CODE.test(value)) return "";
	return value;
}

/** Where a candidate who finished goes: the job they came from, or the jobs. */
function findDestination(job: string): string {
	if (job === "") return route("cJobs");
	return route("cJob", { code: job });
}
