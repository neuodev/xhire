"use client";

/**
 * A candidate's CVs: the zone uploading one, a stored one's size and date, and its name opening it
 * in place (CvLink).
 */

import { type CvId, route } from "@xhire/common";
import type { Cv } from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import { FileText, Upload } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { type ChangeEvent, type DragEvent, useEffect, useState } from "react";

import { CvOpener } from "@/components/applicants/cv";
import { useErrorMessage } from "@/components/candidates/profile";
import { findCvError, type ProfileError } from "@/components/candidates/schema";
import { Field } from "@/components/common/field";

/**
 * A CV to upload, a PDF: dropped on the zone, or picked from the files it opens when clicked
 * (or focused and Enter pressed: it labels the hidden file input). It shows the file picked, if
 * it keeps one, and what is wrong with it.
 */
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

	/**
	 * Reports the file picked, then empties the input, so picking the same file again still
	 * reports it.
	 */
	function change(event: ChangeEvent<HTMLInputElement>) {
		onPick(firstFile(event.target.files));
		event.target.value = "";
	}

	/**
	 * Marks the zone as a file is dragged over it. Without preventDefault on dragover, the browser
	 * would open the dropped file instead.
	 */
	function over(event: DragEvent<HTMLLabelElement>) {
		event.preventDefault();
		setDragging(true);
	}

	/** Reports the file dropped, unless the zone is disabled, keeping the browser from opening it. */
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

/** What is wrong with a file just picked, if anything. */
export function pickedProblem(file: File | null): ProfileError | undefined {
	if (file === null) return "required";
	const problem = findCvError(file);
	if (problem === null) return undefined;
	return problem;
}

/** The first of the files picked or dropped; null for none (the picker cancelled). */
function firstFile(files: FileList | null): File | null {
	if (files === null) return null;
	return files.item(0);
}

/** A CV's size and when it was added, in the page's language: "120 kB · Added 8 Oct 2026". */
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

/** A megabyte, in bytes: 1024 × 1024 = 1,048,576. */
const MEGABYTE = 1024 * 1024;

/**
 * A file's size for Intl to format in the page's language: in kilobytes below a megabyte, at
 * least 1 so a tiny PDF is not "0 kB" (300 bytes reads "1 kB", 120,000 bytes "117 kB"); from a
 * megabyte on, in megabytes to one decimal (2,500,000 bytes reads "2.4 MB").
 */
export function fileSize(bytes: number): { value: number; options: Intl.NumberFormatOptions } {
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

/** A file's name as a link: cut with an ellipsis, underlined on hover. */
const link = "truncate hover:underline focus-visible:outline-2 focus-visible:outline-link";

/**
 * A stored CV's name, opening its PDF in place, in the viewer over the page (applicants/cv.tsx;
 * a new tab on a phone), read from the cCv route: wherever a CV is named, on the profile, the
 * apply form or an application. Opens the CVs a candidate removed from their list too, since an
 * application may still name one. A download is saved under its name.
 */
export function CvLink({ id, name, className }: { id: CvId; name: string; className?: string }) {
	return (
		<CvOpener
			cv={{ src: route("cCv", { id }), name }}
			className={cx(link, className)}
			track="open-cv"
		>
			<bdi>{name}</bdi>
		</CvOpener>
	);
}

/**
 * The file picked to upload, before it is: its name, opening the browser's own copy of it in a
 * new tab, so the candidate can check it is the right one.
 */
function Picked({ file }: { file: File | null }) {
	const url = useObjectUrl(file);
	if (file === null || url === null) return null;
	return (
		<span className="flex min-w-0 items-center gap-1.5 text-body-sm text-body">
			<FileText className="size-4 shrink-0 text-mute" aria-hidden />
			<a href={url} target="_blank" rel="noopener" data-track="open-picked-cv" className={link}>
				<bdi>{file.name}</bdi>
			</a>
		</span>
	);
}

/**
 * A URL the browser serves the file at, for as long as the file is the one picked: a new file,
 * or none, lets the previous URL go, so the browser frees the copy it held. Null without a file.
 */
function useObjectUrl(file: File | null): string | null {
	const [url, setUrl] = useState<string | null>(null);
	useEffect(() => {
		if (file === null) return setUrl(null);
		const created = URL.createObjectURL(file);
		setUrl(created);
		return () => URL.revokeObjectURL(created);
	}, [file]);
	return url;
}
