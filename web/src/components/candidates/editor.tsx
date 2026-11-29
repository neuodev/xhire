"use client";

/**
 * The candidate's profile page's sections: their profile, each field saving itself (ProfileEditor),
 * and their CVs (CvList).
 */
import type { Cv } from "@xhire/db/schemas";
import { FileText, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { CvDetails, CvDrop, CvLink, pickedProblem } from "@/components/candidates/cv";
import { type ProfileFieldStates, ProfileFields } from "@/components/candidates/profile";
import { FIELD_SCHEMAS, type ProfileError, type ProfileForm } from "@/components/candidates/schema";
import { Button } from "@/components/common/button";
import { SettingsSection } from "@/components/settings";
import { type FieldState, useAutosave } from "@/hooks/autosave";
import { addCv, removeCv, saveProfileField } from "@/server/candidates";

/**
 * The candidate's profile on their profile page: the fields they filled in at onboarding, as
 * Linear's account profile, a settings row each (ProfileFields' settings layout), each saving
 * itself a moment after it changes (see useAutosave), with no form and no Save button. `photo` is
 * their photo's key, null for none.
 */
export function ProfileEditor({
	defaults,
	photo,
}: {
	/** Each field as it is saved. */
	defaults: ProfileForm;
	/** Their photo's key: "photos/3f9a…/8c2e….jpg"; null for none. */
	photo: string | null;
}) {
	/** Each field's state, saving itself, as ProfileFields draws them. */
	const fields: ProfileFieldStates = {
		firstName: useProfileField("firstName", defaults.firstName),
		lastName: useProfileField("lastName", defaults.lastName),
		phone: useProfileField("phone", defaults.phone),
		location: useProfileField("location", defaults.location),
		experience: useProfileField("experience", defaults.experience),
		skills: useProfileField("skills", defaults.skills),
		github: useProfileField("github", defaults.github),
		linkedin: useProfileField("linkedin", defaults.linkedin),
		portfolio: useProfileField("portfolio", defaults.portfolio),
	};
	return <ProfileFields fields={fields} photo={photo} layout="settings" />;
}

/**
 * One profile field saving itself: checked by its part of ProfileSchema (FIELD_SCHEMAS), saved
 * by saveProfileField.
 */
function useProfileField<K extends keyof ProfileForm>(
	field: K,
	initial: ProfileForm[K],
): FieldState<ProfileForm[K]> {
	const t = useTranslations("profile.errors");
	return useAutosave({
		initial,
		schema: FIELD_SCHEMAS[field],
		save: (value) => saveProfileField(field, value),
		failed: t("saveFailed"),
	});
}

/**
 * The candidate's CVs, as a settings section (components/settings.tsx): a row each, newest
 * first, opening in a new tab and removable while another remains; then a row holding the drop
 * zone, adding one as soon as it is picked.
 */
export function CvList({
	cvs,
}: {
	/** The candidate's CVs, the newest first. */
	cvs: Cv[];
}) {
	const t = useTranslations("profile");
	/** What is wrong with the CV last picked, as the drop zone says it; undefined for nothing. */
	const [problem, setProblem] = useState<ProfileError | undefined>(undefined);
	/** Whether a CV is on its way up, which keeps the drop zone from taking another. */
	const [busy, setBusy] = useState(false);

	/** Adds the CV picked, once it is a PDF we take; says what is wrong with it otherwise. */
	async function pick(file: File | null) {
		/** Checked here first: none picked, not a PDF, or too large, stops before sending. */
		const found = pickedProblem(file);
		setProblem(found);
		if (file === null || found !== undefined) return;

		/** Sent, then what the server refused it for, if anything. */
		setBusy(true);
		const data = new FormData();
		data.set("cv", file);
		const rejected = await addCv(data);
		setBusy(false);
		setProblem(rejected === null ? undefined : rejected);
	}

	return (
		<SettingsSection title={t("cvs")}>
			{cvs.map((cv) => (
				<CvRow key={cv.id} cv={cv} removable={cvs.length > 1} />
			))}
			<li className="p-3">
				<CvDrop file={null} problem={problem} onPick={pick} disabled={busy} />
			</li>
		</SettingsSection>
	);
}

/**
 * One CV's row, as tall as a settings row (60px): its name, opening the PDF; its size and when it
 * was added; and removing it.
 */
function CvRow({
	cv,
	removable,
}: {
	/** The CV the row shows. */
	cv: Cv;
	/** Whether it can be removed: not while it is the only one. */
	removable: boolean;
}) {
	const t = useTranslations("profile");
	/** Whether it is being removed. */
	const [busy, setBusy] = useState(false);

	/** Removes the CV, the button waiting until it is gone. */
	async function remove() {
		setBusy(true);
		await removeCv(cv.id);
		setBusy(false);
	}

	return (
		<li className="flex min-h-15 items-center gap-3 px-4 py-3">
			<FileText className="size-4 shrink-0 text-mute" aria-hidden />
			<div className="flex min-w-0 flex-1 flex-col">
				<CvLink id={cv.id} name={cv.name} className="text-ui-label text-ink" />
				<CvDetails cv={cv} />
			</div>
			<Button
				variant="ghost"
				size="icon"
				onClick={remove}
				track="remove-cv"
				disabled={busy || !removable}
				aria-label={t("removeCv", { name: cv.name })}
				title={removeTitle(removable, t("keepOne"), t("removeCv", { name: cv.name }))}
			>
				<Trash2 className="size-4" aria-hidden />
			</Button>
		</li>
	);
}

/**
 * The remove button's title: what it does, or, on the last CV, why it cannot go, as there must be
 * one to apply with:
 *   (true, …, "Remove cv.pdf") → "Remove cv.pdf";  (false, "Keep one CV", …) → "Keep one CV"
 */
function removeTitle(removable: boolean, keepOne: string, remove: string): string {
	if (removable) return remove;
	return keepOne;
}
