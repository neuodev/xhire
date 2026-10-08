"use client";

import type { Cv } from "@xhire/db/schemas";
import { FileText, Upload } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { type ChangeEvent, type DragEvent, useState } from "react";

import { useErrorMessage } from "@/components/candidates/profile";
import { cvError, type ProfileError } from "@/components/candidates/schema";
import { Field } from "@/components/common/field";

// A CV to upload, a PDF: dropped on the zone, or picked from the files it opens when clicked
// (or focused and Enter pressed: it labels the hidden file input). It shows the file picked, if
// it keeps one, and what is wrong with it.
export function CvDrop({
	file,
	problem,
	onPick,
	disabled,
}: {
	file: File | null;
	problem: ProfileError | undefined;
	onPick(file: File | null): void;
	disabled?: boolean;
}) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	const [dragging, setDragging] = useState(false);

	function change(event: ChangeEvent<HTMLInputElement>) {
		onPick(firstFile(event.target.files));
		// Picking the same file again still reports it.
		event.target.value = "";
	}

	// Without preventDefault on dragover, the browser would open the dropped file instead.
	function over(event: DragEvent<HTMLLabelElement>) {
		event.preventDefault();
		setDragging(true);
	}

	function drop(event: DragEvent<HTMLLabelElement>) {
		event.preventDefault();
		setDragging(false);
		if (disabled === true) return;
		onPick(firstFile(event.dataTransfer.files));
	}

	return (
		<Field id="cv" label={t("fields.cv")} hideLabel error={message(problem)}>
			<label
				htmlFor="cv"
				onDragOver={over}
				onDragLeave={() => setDragging(false)}
				onDrop={drop}
				data-dragging={dragging}
				aria-invalid={problem !== undefined}
				aria-disabled={disabled === true}
				className="flex cursor-pointer flex-col items-center gap-2 rounded-md border border-dashed border-hairline bg-canvas px-6 py-8 text-center transition-colors hover:border-mute has-focus-visible:outline-2 has-focus-visible:outline-link aria-disabled:pointer-events-none aria-disabled:opacity-50 aria-invalid:border-error data-[dragging=true]:border-link data-[dragging=true]:bg-link-soft"
			>
				<Upload className="size-5 text-mute" aria-hidden />
				<span className="text-label-sm text-ink">{t("upload")}</span>
				<span className="text-body-sm text-mute">{t("hints.cv")}</span>
				<input
					id="cv"
					type="file"
					accept="application/pdf"
					onChange={change}
					disabled={disabled}
					className="sr-only"
				/>
			</label>
			<Picked file={file} />
		</Field>
	);
}

// What is wrong with a file just picked, if anything.
export function pickedProblem(file: File | null): ProfileError | undefined {
	if (file === null) return "required";
	const problem = cvError(file);
	if (problem === null) return undefined;
	return problem;
}

function firstFile(files: FileList | null): File | null {
	if (files === null) return null;
	return files.item(0);
}

// A CV's size and when it was added, in the page's language: "120 kB · Added 8 Oct 2026".
export function CvDetails({ cv }: { cv: Pick<Cv, "size" | "createdAt"> }) {
	const t = useTranslations("profile");
	const format = useFormatter();
	const locale = useLocale();
	const size = fileSize(cv.size);
	const details = t("cvDetails", {
		size: new Intl.NumberFormat(locale, size.options).format(size.value),
		date: format.dateTime(cv.createdAt, { dateStyle: "medium" }),
	});
	return <span className="text-body-sm text-mute">{details}</span>;
}

const MEGABYTE = 1024 * 1024;

// A file's size for Intl to format in the page's language: in kilobytes below a megabyte, at
// least 1 so a tiny PDF is not "0 kB" (300 bytes reads "1 kB", 120,000 bytes "117 kB"); from a
// megabyte on, in megabytes to one decimal (2,500,000 bytes reads "2.4 MB").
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

function Picked({ file }: { file: File | null }) {
	if (file === null) return null;
	return (
		<span className="flex min-w-0 items-center gap-1.5 text-body-sm text-body">
			<FileText className="size-4 shrink-0 text-mute" aria-hidden />
			<bdi className="truncate">{file.name}</bdi>
		</span>
	);
}
