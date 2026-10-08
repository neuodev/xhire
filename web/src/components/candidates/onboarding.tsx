"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { CvDrop, pickedProblem } from "@/components/candidates/cv";
import { ProfileFields } from "@/components/candidates/profile";
import { type ProfileError, type ProfileForm, ProfileSchema } from "@/components/candidates/schema";
import { Button } from "@/components/common/button";
import { Section } from "@/components/common/section";
import { useForm } from "@/hooks/form";
import { onboard } from "@/server/candidates";

// A new candidate's profile: who they are, where they live, their links and their first CV,
// starting from what their Clerk account already holds (see toNewProfileForm). Submitting saves
// it all and takes them back to the job they signed up from.
export function OnboardingForm({ job, defaults }: { job: string; defaults: ProfileForm }) {
	const t = useTranslations();
	const [cv, setCv] = useState<File | null>(null);
	const [cvProblem, setCvProblem] = useState<ProfileError | undefined>(undefined);
	const [busy, setBusy] = useState(false);

	const form = useForm({
		schema: ProfileSchema,
		defaults,
		onSubmit: async (values) => {
			if (cv === null) return;
			setBusy(true);
			const data = new FormData();
			data.set("values", JSON.stringify(values));
			data.set("cv", cv);
			data.set("job", job);
			const { cv: problem, ...errors } = await onboard(data);
			setBusy(false);
			setCvProblem(problem);
			form.fail(errors);
		},
	});

	// The CV is checked with the other fields, so every problem shows at once.
	function submit(event: FormEvent<HTMLFormElement>) {
		if (cv === null) setCvProblem("required");
		form.handleSubmit(event);
	}

	function pick(file: File | null) {
		setCv(file);
		setCvProblem(pickedProblem(file));
	}

	return (
		<form onSubmit={submit} noValidate className="flex w-full max-w-2xl flex-col gap-6">
			<ProfileFields form={form} />
			<Section title={t("profile.cv")}>
				<CvDrop file={cv} problem={cvProblem} onPick={pick} />
			</Section>
			<Button type="submit" size="lg" disabled={busy} className="self-end">
				{t("candidateOnboarding.submit")}
			</Button>
		</form>
	);
}
