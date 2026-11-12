"use client";

/**
 * A CV opened in place, in a viewer over the page (CvOpener), wherever one is named by its file's
 * name: as a property's value drawn as the rail's other links (CvValue), on the recruiter's
 * applicant page and the candidate's application page; elsewhere on the candidate's pages, as a
 * link (candidates/cv.tsx).
 *
 *   CV   ▤ cv-galal-ahmed-2026.pdf   → the viewer over the page
 */

import { Dialog } from "@base-ui/react/dialog";
import { cx } from "class-variance-authority";
import { Download, FileText, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { Button, buttonVariants } from "@/components/common/button";
import { Skeleton } from "@/components/common/skeleton";

/** A CV: where it is read from, and the name a download is saved as. */
export type CvFile = { src: string; name: string };

/** What opens a CV: its look, its analytics id, and what it shows. */
type OpenerProps = {
	cv: CvFile;
	/** Its classes, the button and the link alike. */
	className: string;
	/** Its analytics id, as `data-track`. */
	track: string;
	children: ReactNode;
};

/**
 * What opens the CV in place: from md up a button opening the viewer over the page; a phone
 * browser can't show a PDF in a frame (some download it instead), so below md the same look is a
 * link opening it in a new tab.
 *   <CvOpener cv={cv} className="underline" track="open-cv"><bdi>{cv.name}</bdi></CvOpener>
 */
export function CvOpener({ cv, className, track, children }: OpenerProps) {
	return (
		<>
			<CvViewer cv={cv} className={className} track={track}>
				{children}
			</CvViewer>
			<a
				href={cv.src}
				target="_blank"
				rel="noopener"
				data-track={track}
				className={cx(className, "md:hidden")}
			>
				{children}
			</a>
		</>
	);
}

/**
 * The value's look, the button and the link alike, as the rail's other links (GitHub, LinkedIn):
 * Linear's 28px property chip, its text inset 8px as a select's value, a pill filled on hover.
 */
const VALUE =
	"flex h-7 w-fit max-w-full items-center gap-2 rounded-pill px-2 text-body-md text-ink transition-colors hover:bg-ghost-hover focus-visible:outline-2 focus-visible:outline-link";

/**
 * A CV as a property's value, on the recruiter's applicant page and the candidate's application
 * page alike: a file's icon, then its name as it was sent, opening it in place.
 *   ▤ cv-galal-ahmed-2026.pdf → the viewer over the page
 */
export function CvValue({ cv }: { cv: CvFile }) {
	return (
		<CvOpener cv={cv} className={VALUE} track="view-cv">
			<FileText className="size-3.5 shrink-0 text-mute" aria-hidden />
			<bdi className="min-w-0 truncate">{cv.name}</bdi>
		</CvOpener>
	);
}

/**
 * The CV over the page, opened by its trigger (from md up), as Google Drive previews a file: the
 * page dimmed almost to black, a bar along the top (close, a CV's icon, download), and the PDF in
 * the middle at its own width. It is always dark, whatever the page's theme. Escape, the close
 * button, or a click on the dimmed page beside the PDF closes it: the popup is only the bar and the
 * PDF, so the rest is the backdrop, and a click there is a click outside.
 */
function CvViewer({ cv, className, track, children }: OpenerProps) {
	const t = useTranslations("applicants");
	return (
		<Dialog.Root>
			<Dialog.Trigger
				data-track={track}
				className={cx("cursor-pointer text-start", className, "max-md:hidden")}
			>
				{children}
			</Dialog.Trigger>
			<Dialog.Portal>
				<Dialog.Backdrop className="fixed inset-0 z-50 bg-black/85" />
				<Dialog.Popup className="text-ink outline-none scheme-dark">
					<header className="fixed inset-x-0 top-0 z-50 flex h-14 items-center gap-3 px-4">
						<Dialog.Close
							aria-label={t("close")}
							title={t("close")}
							render={<Button variant="ghost" size="icon" track="close-cv" />}
						>
							<X className="size-4" />
						</Dialog.Close>
						<FileText className="size-5 shrink-0 text-mute" />
						<Dialog.Title className="sr-only">{t("cv")}</Dialog.Title>
						<span className="flex-1" />
						<a
							href={cv.src}
							download={cv.name}
							data-track="download-cv"
							className={buttonVariants({ variant: "ghost" })}
						>
							<Download className="size-4" />
							{t("download")}
						</a>
					</header>
					<CvFrame src={cv.src} />
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

/** Where the PDF sits in the viewer: under the bar, centred, at most a page's reading width. */
const FRAME =
	"fixed inset-x-4 top-14 z-50 mx-auto h-[calc(100dvh-4.5rem)] w-[calc(100%-2rem)] max-w-4xl rounded-md";

/**
 * The PDF, with a skeleton of a CV's page in its place until it has loaded. The frame is hidden,
 * not left out, while it loads, so it loads at once. It mounts each time the viewer opens (the
 * popup unmounts on close), so a second look starts from the skeleton again, briefly, as the
 * browser has the file by then.
 */
function CvFrame({ src }: { src: string }) {
	const t = useTranslations("applicants");
	const [loaded, setLoaded] = useState(false);
	return (
		<>
			<PageSkeleton show={!loaded} />
			<iframe
				src={src}
				title={t("cv")}
				onLoad={() => setLoaded(true)}
				className={cx(FRAME, "bg-canvas-elevated", !loaded && "invisible")}
			/>
		</>
	);
}

/**
 * The widths of a CV page's skeleton lines, as fractions of the page: a paragraph's ragged end.
 * Each is different, so each is its line's key.
 */
const LINES = ["w-full", "w-11/12", "w-5/6", "w-4/5", "w-3/4", "w-2/3"];

/**
 * A CV's first page while it loads, where the PDF will be: the name, the line of contacts under
 * it, then two sections of a heading and its text. Screen readers hear that the CV is loading.
 */
function PageSkeleton({ show }: { show: boolean }) {
	const t = useTranslations("applicants");
	if (!show) return null;
	return (
		<div role="status" className={cx(FRAME, "flex flex-col gap-8 bg-canvas-elevated p-12")}>
			<span className="sr-only">{t("loadingCv")}</span>
			<div className="flex flex-col gap-3">
				<Skeleton className="h-8 w-1/3" />
				<Skeleton className="h-3 w-2/3" />
			</div>
			<SectionSkeleton />
			<SectionSkeleton />
		</div>
	);
}

/** One section of a CV's page: its heading, then its lines. */
function SectionSkeleton() {
	return (
		<div className="flex flex-col gap-2.5">
			<Skeleton className="mb-1 h-4 w-40" />
			{LINES.map((width) => (
				<LineSkeleton key={width} width={width} />
			))}
		</div>
	);
}

/** One line of a section's text, `width` of the page wide. */
function LineSkeleton({ width }: { width: string }) {
	return <Skeleton className={cx("h-3", width)} />;
}
