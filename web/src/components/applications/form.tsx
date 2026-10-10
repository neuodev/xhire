"use client";

import type { Cv } from "@xhire/db/schemas";
import { FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { CvDetails, CvDrop, CvLink, pickedProblem } from "@/components/candidates/cv";
import type { ProfileError } from "@/components/candidates/schema";
import { Button } from "@/components/common/button";
import { type ApplyProblem, apply, uploadCv } from "@/server/applications";

type Props = {
	// The job's public code, which the application is for.
	code: string;
	// The CVs on the candidate's list, newest first.
	cvs: Cv[];
};

// The application to a job: the CV to send, picked from the candidate's list (their newest to
// start with), or uploaded here, which adds it to their list and picks it; then "Apply". Once it
// goes through, the candidate lands on their application's page (see apply).
export function ApplyForm({ code, cvs: initial }: Props) {
	const t = useTranslations("posting.apply");
	const [cvs, setCvs] = useState(initial);
	const [chosen, setChosen] = useState(firstId(initial));
	const [uploadProblem, setUploadProblem] = useState<ProfileError | undefined>(undefined);
	const [problem, setProblem] = useState<ApplyProblem | null>(null);
	const [busy, setBusy] = useState(false);

	// Uploads the file picked and picks it. A file already on the list (the same file under the
	// same name) is picked where it is, rather than added twice.
	async function upload(file: File | null) {
		const found = pickedProblem(file);
		setUploadProblem(found);
		if (file === null || found !== undefined) return;
		setBusy(true);
		const data = new FormData();
		data.set("cv", file);
		const result = await uploadCv(data);
		setBusy(false);
		if ("problem" in result) return setUploadProblem(result.problem);
		setCvs((current) => [result.cv, ...current.filter((cv) => cv.id !== result.cv.id)]);
		setChosen(result.cv.id);
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (chosen === null) return;
		setBusy(true);
		setProblem(await apply({ code, cvId: chosen }));
		setBusy(false);
	}

	return (
		<form onSubmit={submit} className="flex flex-col gap-4">
			<fieldset className="flex flex-col gap-2">
				<legend className="mb-2 text-label-sm text-ink">{t("pickCv")}</legend>
				{cvs.map((cv) => (
					<CvChoice
						key={cv.id}
						cv={cv}
						chosen={cv.id === chosen}
						onChoose={() => setChosen(cv.id)}
					/>
				))}
			</fieldset>
			<CvDrop file={null} problem={uploadProblem} onPick={upload} disabled={busy} />
			<Problem problem={problem} />
			<Button
				type="submit"
				size="lg"
				track="apply"
				disabled={busy || chosen === null}
				className="self-start"
			>
				{t("submit")}
			</Button>
		</form>
	);
}

// The id of the CV picked to start with: the newest, or none for an empty list.
function firstId(cvs: Cv[]): string | null {
	const newest = cvs.at(0);
	if (newest === undefined) return null;
	return newest.id;
}

// One CV to send: a radio button with its name, size and when it was added. The whole row picks
// it, and the picked one is outlined; its name also opens the PDF in a new tab.
function CvChoice({ cv, chosen, onChoose }: { cv: Cv; chosen: boolean; onChoose(): void }) {
	return (
		<label className="flex cursor-pointer items-center gap-3 rounded-sm border border-hairline px-4 py-3 has-checked:border-ink has-focus-visible:outline-2 has-focus-visible:outline-link">
			<input
				type="radio"
				name="cv"
				value={cv.id}
				checked={chosen}
				onChange={onChoose}
				className="accent-ink"
			/>
			<FileText className="size-4 shrink-0 text-mute" aria-hidden />
			<span className="flex min-w-0 flex-1 flex-col">
				<CvLink id={cv.id} name={cv.name} className="self-start text-body-md text-ink" />
				<CvDetails cv={cv} />
			</span>
		</label>
	);
}

// Why the application did not go through, if it did not.
function Problem({ problem }: { problem: ApplyProblem | null }) {
	const t = useTranslations("posting.apply.errors");
	if (problem === null) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t(problem)}
		</p>
	);
}
