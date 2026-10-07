"use server";

import { orNull, route, safe, safeAsync, type UserId } from "@xhire/common";
import { type ChosenLocation, chosenLocation, JOB_CODE, models } from "@xhire/db";
import { redirect } from "next/navigation";
import { z } from "zod";

import { requireCandidateAccount } from "@/auth/candidate";
import {
	cvError,
	type OnboardingErrors,
	OnboardingSchema,
	type OnboardingValues,
} from "@/components/candidates/schema";
import { bucket } from "@/server/bucket";

// The candidate's server actions. Every export of a "use server" file is a public endpoint the
// browser can call, so each re-checks the candidate, and nothing else is exported from here.

// The places matching what the candidate typed, best first: our list of Egypt's places.
export async function searchPlaces(query: string): Promise<ChosenLocation[]> {
	await requireCandidateAccount();
	const places = await models.locations.search(null, z.string().max(200).parse(query));
	return places.map(chosenLocation);
}

// What the onboarding form sends: its values as JSON, the CV, and the job to return to.
const SubmissionSchema = z.strictObject({
	values: z.string(),
	cv: z.instanceof(File),
	job: z.string(),
});

// Saves a new candidate's profile and first CV, then takes them back to the job they came from
// (or to the jobs to browse). Returns what is wrong when the form does not check out.
export async function onboard(data: FormData): Promise<OnboardingErrors> {
	const { userId } = await requireCandidateAccount();
	const submission = SubmissionSchema.parse(Object.fromEntries(data));

	const json = safe(() => JSON.parse(submission.values));
	if (json.errored()) throw new Error("The onboarding form sent values that are not JSON");
	const parsed = OnboardingSchema.safeParse(json.unwrap());
	if (!parsed.success) throw new Error("The onboarding form sent values it should have rejected");

	const values = parsed.data;
	const locationId = await resolvePlace(values.location);
	if (locationId === null) return { location: "place" };
	const cv = submission.cv;
	const problem = await checkCv(cv);
	if (problem !== null) return { cv: problem };

	await saveProfile({ userId, values, locationId, cv });
	redirect(await nextPage(submission.job));
}

// The listed place the address field names: the one picked from its suggestions, else the one
// with exactly the typed name. Null when neither is one of ours: a candidate cannot add places.
async function resolvePlace(location: OnboardingValues["location"]): Promise<string | null> {
	const place = await findPlace(location);
	if (place === null) return null;
	return place.id;
}

function findPlace(location: OnboardingValues["location"]) {
	if (location.picked !== null) return models.locations.get(null, location.picked.id);
	return models.locations.find(null, location.text);
}

// What is wrong with the CV: not a PDF (by its type and its first bytes), or over 5 MB.
async function checkCv(cv: File) {
	const problem = cvError(cv);
	if (problem !== null) return problem;
	const head = new TextDecoder().decode(await cv.slice(0, 5).arrayBuffer());
	if (head !== "%PDF-") return "cvType";
	return null;
}

// Stores the CV in the bucket, then the profile and the CV's row together. If the rows cannot
// be saved, the stored file goes too, so no file is left that nothing points to.
async function saveProfile({
	userId,
	values,
	locationId,
	cv,
}: {
	userId: UserId;
	values: OnboardingValues;
	locationId: string;
	cv: File;
}) {
	const key = `cvs/${userId}/${crypto.randomUUID()}.pdf`;
	await bucket().put(key, await cv.arrayBuffer(), {
		httpMetadata: { contentType: "application/pdf" },
	});

	const saved = await safeAsync(() =>
		models.candidates.onboard({
			userId,
			profile: {
				name: values.name,
				phone: values.phone,
				locationId,
				github: orNull(values.github),
				linkedin: orNull(values.linkedin),
				portfolio: orNull(values.portfolio),
			},
			cv: { key, name: cv.name, size: cv.size },
		}),
	);
	if (saved.errored()) {
		await bucket().delete(key);
		throw saved.error();
	}
}

// The job the candidate was applying to when they signed up, if it is still published; else
// the jobs to browse.
async function nextPage(code: string): Promise<string> {
	if (!JOB_CODE.test(code)) return route("cJobs");
	const job = await models.jobs.getPublished(code);
	if (job === null) return route("cJobs");
	return route("posting", { code });
}
