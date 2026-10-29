"use client";

import { useTranslations } from "next-intl";
import { type SubmitEvent, useState } from "react";

import { CvDrop, pickedProblem } from "@/components/candidates/cv";
import { type ProfileFieldStates, ProfileFields } from "@/components/candidates/profile";
import { type ProfileError, type ProfileForm, ProfileSchema } from "@/components/candidates/schema";
import { Button } from "@/components/common/button";
import { Form } from "@/components/common/form";
import { Section } from "@/components/common/section";
import type { FieldState } from "@/hooks/autosave";
import { useForm } from "@/hooks/form";
import { onboard } from "@/server/candidates";

/**
 * A new candidate's profile: who they are, where they live, their links and their first CV,
 * starting from what their Clerk account already holds (see toNewProfileForm). Submitting saves
 * it all and takes them back to the job they signed up from.
 */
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
	function submit(event: SubmitEvent<HTMLFormElement>) {
		if (cv === null) setCvProblem("required");
		form.handleSubmit(event);
	}

	function pick(file: File | null) {
		setCv(file);
		setCvProblem(pickedProblem(file));
	}

	return (
		<Form onSubmit={submit} noValidate busy={busy} className="flex w-full max-w-2xl flex-col gap-6">
			<ProfileFields fields={bindAll(form)} />
			<Section title={t("profile.cv")}>
				<CvDrop file={cv} problem={cvProblem} onPick={pick} />
			</Section>
			<Button type="submit" size="lg" track="save-profile" busy={busy} className="self-end">
				{t("candidateOnboarding.submit")}
			</Button>
		</Form>
	);
}

type OnboardingFormState = ReturnType<typeof useForm<typeof ProfileSchema>>;

/**
 * Every field, bound to the one form onboarding submits. Nothing saves before the submit, so no
 * field is ever saving on its own.
 */
function bindAll(form: OnboardingFormState): ProfileFieldStates {
	return {
		firstName: bind(form, "firstName"),
		lastName: bind(form, "lastName"),
		phone: bind(form, "phone"),
		location: bind(form, "location"),
		experience: bind(form, "experience"),
		skills: bind(form, "skills"),
		github: bind(form, "github"),
		linkedin: bind(form, "linkedin"),
		portfolio: bind(form, "portfolio"),
	};
}

function bind<K extends keyof ProfileForm>(
	form: OnboardingFormState,
	field: K,
): FieldState<ProfileForm[K]> {
	return {
		value: form.state[field],
		onChange: (value) => form.set(field, value),
		error: form.errors[field],
		saving: false,
		saved: false,
	};
}
