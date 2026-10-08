"use client";

import { route } from "@xhire/common";
import type { Cv } from "@xhire/db/schemas";
import { FileText, Trash2 } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { CvDrop, pickedProblem } from "@/components/candidates/cv";
import { type ProfileFieldStates, ProfileFields } from "@/components/candidates/profile";
import { FIELD_SCHEMAS, type ProfileError, type ProfileForm } from "@/components/candidates/schema";
import { Button } from "@/components/common/button";
import { Section } from "@/components/common/section";
import { type FieldState, useAutosave } from "@/hooks/autosave";
import { addCv, removeCv, saveProfileField } from "@/server/candidates";

// The candidate's profile on their profile page: the fields they filled in at onboarding, each
// saving itself a moment after it changes (see useAutosave), with no form and no Save button.
export function ProfileEditor({ defaults }: { defaults: ProfileForm }) {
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
	return (
		<div className="flex flex-col gap-6">
			<ProfileFields fields={fields} />
		</div>
	);
}

// One profile field saving itself: checked by its part of ProfileSchema (FIELD_SCHEMAS), saved
// by saveProfileField.
function useProfileField<K extends keyof ProfileForm>(
	field: K,
	initial: ProfileForm[K],
): FieldState<ProfileForm[K]> {
	return useAutosave({
		initial,
		schema: FIELD_SCHEMAS[field],
		save: (value) => saveProfileField(field, value),
		failed: "saveFailed",
	});
}

// The candidate's CVs, newest first, each opening in a new tab and removable while another
// remains; and a drop zone adding one as soon as it is picked.
export function CvList({ cvs }: { cvs: Cv[] }) {
	const t = useTranslations("profile");
	const [problem, setProblem] = useState<ProfileError | undefined>(undefined);
	const [busy, setBusy] = useState(false);

	async function pick(file: File | null) {
		const found = pickedProblem(file);
		setProblem(found);
		if (file === null || found !== undefined) return;
		setBusy(true);
		const data = new FormData();
		data.set("cv", file);
		const rejected = await addCv(data);
		setBusy(false);
		setProblem(rejected === null ? undefined : rejected);
	}

	return (
		<Section title={t("cvs")}>
			<ul className="flex flex-col divide-y divide-hairline rounded-sm border border-hairline">
				{cvs.map((cv) => (
					<CvRow key={cv.id} cv={cv} removable={cvs.length > 1} />
				))}
			</ul>
			<CvDrop file={null} problem={problem} onPick={pick} disabled={busy} />
		</Section>
	);
}

// One CV: its name, opening the PDF; its size and when it was added; and removing it.
function CvRow({ cv, removable }: { cv: Cv; removable: boolean }) {
	const t = useTranslations("profile");
	const format = useFormatter();
	const locale = useLocale();
	const [busy, setBusy] = useState(false);

	async function remove() {
		setBusy(true);
		await removeCv(cv.id);
		setBusy(false);
	}

	const size = fileSize(cv.size);
	const details = t("cvDetails", {
		size: new Intl.NumberFormat(locale, size.options).format(size.value),
		date: format.dateTime(cv.createdAt, { dateStyle: "medium" }),
	});

	return (
		<li className="flex items-center gap-3 px-4 py-3">
			<FileText className="size-4 shrink-0 text-mute" aria-hidden />
			<div className="flex min-w-0 flex-1 flex-col">
				<a
					href={route("cCv", { id: cv.id })}
					target="_blank"
					rel="noopener"
					className="truncate text-body-md text-ink hover:underline"
				>
					<bdi>{cv.name}</bdi>
				</a>
				<span className="text-body-sm text-mute">{details}</span>
			</div>
			<Button
				variant="ghost"
				size="icon"
				onClick={remove}
				disabled={busy || !removable}
				aria-label={t("removeCv", { name: cv.name })}
				title={removeTitle(removable, t("keepOne"), t("removeCv", { name: cv.name }))}
			>
				<Trash2 className="size-4" aria-hidden />
			</Button>
		</li>
	);
}

const MEGABYTE = 1024 * 1024;

// A file's size for Intl to format in the page's language: in kilobytes below a megabyte (so a
// small PDF is not "0 MB"), else in megabytes to one decimal.
function fileSize(bytes: number): { value: number; options: Intl.NumberFormatOptions } {
	const unit: Intl.NumberFormatOptions = {
		style: "unit",
		unitDisplay: "short",
		maximumFractionDigits: 1,
	};
	if (bytes < MEGABYTE) {
		const kilobytes = Math.max(1, Math.round(bytes / 1024));
		return { value: kilobytes, options: { ...unit, unit: "kilobyte" } };
	}
	return { value: bytes / MEGABYTE, options: { ...unit, unit: "megabyte" } };
}

// Why the last CV cannot go: there must be one to apply with.
function removeTitle(removable: boolean, keepOne: string, remove: string): string {
	if (removable) return remove;
	return keepOne;
}
