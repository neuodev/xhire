"use client";

import { type Cv, MAX_MONTHLY_SALARY } from "@xhire/db/schemas";
import { FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { type SubmitEvent, useState } from "react";

import { useAmount } from "@/components/applications/salary";
import {
	readSalary,
	type SalaryError,
	type SalaryErrors,
	type SalaryForm,
} from "@/components/applications/schema";
import { CvDetails, CvDrop, CvLink, pickedProblem } from "@/components/candidates/cv";
import type { ProfileError } from "@/components/candidates/schema";
import { AmountInput } from "@/components/common/amount";
import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Form } from "@/components/common/form";
import { type ApplyProblem, apply, uploadCv } from "@/server/applications";

type Props = {
	/** The job's public code, which the application is for. */
	code: string;
	/** The CVs on the candidate's list, newest first. */
	cvs: Cv[];
};

/**
 * The application to a job: the CV to send, picked from the candidate's list (their newest to
 * start with), or uploaded here, which adds it to their list and picks it; the salary they ask
 * for; then "Apply". Once it goes through, the candidate lands on their application's page (see
 * apply).
 */
export function ApplyForm({ code, cvs: initial }: Props) {
	const t = useTranslations("posting.apply");
	const [cvs, setCvs] = useState(initial);
	const [chosen, setChosen] = useState(firstId(initial));
	const [uploadProblem, setUploadProblem] = useState<ProfileError | undefined>(undefined);
	const [salary, setSalary] = useState<SalaryForm>({ min: "", max: "" });
	const [salaryErrors, setSalaryErrors] = useState<SalaryErrors>({});
	const [problem, setProblem] = useState<ApplyProblem | null>(null);
	const [uploading, setUploading] = useState(false);
	const [submitting, setSubmitting] = useState(false);

	// Uploads the file picked and picks it. A file already on the list (the same file under the
	// same name) is picked where it is, rather than added twice.
	async function upload(file: File | null) {
		const found = pickedProblem(file);
		setUploadProblem(found);
		if (file === null || found !== undefined) return;
		setUploading(true);
		const data = new FormData();
		data.set("cv", file);
		const result = await uploadCv(data);
		setUploading(false);
		if ("problem" in result) return setUploadProblem(result.problem);
		setCvs((current) => [result.cv, ...current.filter((cv) => cv.id !== result.cv.id)]);
		setChosen(result.cv.id);
	}

	// After a submit shows errors, every change checks again, so a fixed error goes at once.
	function changeSalary(next: SalaryForm) {
		setSalary(next);
		if (salaryErrors.min === undefined && salaryErrors.max === undefined) return;
		setSalaryErrors(errorsOf(next));
	}

	async function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		if (chosen === null) return;
		const read = readSalary(salary);
		if ("errors" in read) return setSalaryErrors(read.errors);
		setSalaryErrors({});
		setSubmitting(true);
		setProblem(await apply({ code, cvId: chosen, salary: read.salary }));
		setSubmitting(false);
	}

	return (
		<Form onSubmit={submit} busy={uploading || submitting} className="flex flex-col gap-4">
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
			<CvDrop file={null} problem={uploadProblem} onPick={upload} disabled={uploading} />
			<SalaryFields value={salary} errors={salaryErrors} onChange={changeSalary} />
			<Problem problem={problem} />
			<Button
				type="submit"
				size="lg"
				track="apply"
				busy={submitting}
				disabled={chosen === null}
				className="self-start"
			>
				{t("submit")}
			</Button>
		</Form>
	);
}

/** What is still wrong with the salary typed, if anything. */
function errorsOf(salary: SalaryForm): SalaryErrors {
	const read = readSalary(salary);
	if ("errors" in read) return read.errors;
	return {};
}

type SalaryProps = {
	value: SalaryForm;
	errors: SalaryErrors;
	onChange(value: SalaryForm): void;
};

/**
 * From, To and the currency on one row, even on a phone, in the page's direction (Arabic reads
 * «من … إلى … ج.م»); then any errors.
 */
function SalaryFields({ value, errors, onChange }: SalaryProps) {
	const t = useTranslations("posting.apply.salary");
	return (
		<fieldset className="flex flex-col gap-2">
			<legend className="mb-1 text-label-sm text-ink">{t("label")}</legend>
			<p className="text-body-sm text-mute">{t("hint")}</p>
			<div className="grid max-w-sm grid-cols-[1fr_1fr_auto] items-end gap-3">
				<Amount
					end="min"
					value={value.min}
					error={errors.min}
					onChange={(min) => onChange({ ...value, min })}
				/>
				<Amount
					end="max"
					value={value.max}
					error={errors.max}
					onChange={(max) => onChange({ ...value, max })}
				/>
				<span className="flex h-9 items-center text-body-md text-mute">{t("currency")}</span>
			</div>
			<SalaryMessages errors={errors} />
		</fieldset>
	);
}

type AmountProps = {
	end: "min" | "max";
	value: string;
	error: SalaryError | undefined;
	onChange(value: string): void;
};

/** One end of the range, grouped as it is typed (see AmountInput). */
function Amount({ end, value, error, onChange }: AmountProps) {
	const t = useTranslations("posting.apply.salary");
	return (
		<Field id={`salary-${end}`} label={t(`${end}.label`)}>
			<AmountInput
				id={`salary-${end}`}
				autoComplete="off"
				value={value}
				onChange={onChange}
				placeholder={t(`${end}.placeholder`)}
				aria-invalid={error !== undefined}
				aria-describedby={describedBy(error)}
			/>
		</Field>
	);
}

/** The id of the message describing the input's error, if any. */
function describedBy(error: SalaryError | undefined): string | undefined {
	if (error === undefined) return undefined;
	return messageId(error);
}

function messageId(error: SalaryError): string {
	return `salary-error-${error}`;
}

/** Each error once: two empty inputs show one "Enter both amounts.". */
function SalaryMessages({ errors }: { errors: SalaryErrors }) {
	const shown = [...new Set([errors.min, errors.max])].filter((error) => error !== undefined);
	return shown.map((error) => <SalaryMessage key={error} error={error} />);
}

function SalaryMessage({ error }: { error: SalaryError }) {
	const t = useTranslations("posting.apply.salary.errors");
	const amount = useAmount();
	return (
		<p id={messageId(error)} role="alert" className="text-body-sm text-error">
			{t(error, { max: amount(MAX_MONTHLY_SALARY) })}
		</p>
	);
}

/** The id of the CV picked to start with: the newest, or none for an empty list. */
function firstId(cvs: Cv[]): string | null {
	const newest = cvs.at(0);
	if (newest === undefined) return null;
	return newest.id;
}

/**
 * One CV to send: a radio button with its name, size and when it was added. The whole row picks
 * it, and the picked one is outlined; its name also opens the PDF in a new tab.
 */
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

/** Why the application did not go through, if it did not. */
function Problem({ problem }: { problem: ApplyProblem | null }) {
	const t = useTranslations("posting.apply.errors");
	if (problem === null) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t(problem)}
		</p>
	);
}
