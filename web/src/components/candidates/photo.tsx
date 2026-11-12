"use client";

import { safe } from "@xhire/common";
import { Pencil } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ChangeEvent, useRef, useState, useTransition } from "react";

import { assetUrl } from "@/blog/posts";
import { EmptyAvatar } from "@/components/applicants/avatar";
import { Button } from "@/components/common/button";
import { Spinner } from "@/components/common/spinner";
import { Tooltip } from "@/components/common/tooltip";
import { removePhoto, savePhoto } from "@/server/photos";
import { findPhotoProblem, PHOTO_EXTENSIONS, type PhotoProblem } from "@/users/photo";

/** The photo's size, in pixels: DESIGN.md's 32px user avatar (size-8). */
const PHOTO_PX = 32;

/** What went wrong with the last photo, as the key of its message: the file, or saving it. */
type Problem = PhotoProblem | "failed";

/**
 * The candidate's photo, at a settings row's end, as Linear's: the photo is the way to change it,
 * darkening under a pencil while hovered, with what it does in a tooltip. A change saves at once
 * (server/photos.ts), then the page is read again, which brings the new `photo` (its key in the
 * public bucket; null for none, shown as the empty profile, with no "Remove"). The row says what
 * it takes, so only an error shows under it.
 *
 *   (Remove photo) (◉)   hovered: ◉ darkened, ✎ over it, "Change photo" above it
 */
export function Photo({ photo }: { photo: string | null }) {
	const t = useTranslations("profile.photo");
	const router = useRouter();
	const input = useRef<HTMLInputElement>(null);
	const [busy, startTransition] = useTransition();
	const [problem, setProblem] = useState<Problem | null>(null);

	/** Saves a change, then reads the page again for the photo as it is now. */
	function change(save: () => Promise<PhotoProblem | null>) {
		startTransition(async () => {
			const saved = await safe(save);
			if (saved.errored()) return setProblem("failed");
			setProblem(saved.unwrap());
			router.refresh();
		});
	}

	/** Takes the file picked, saving it if it can be a photo; the same one can be picked again after. */
	function pick(event: ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.item(0);
		event.target.value = "";
		if (file === null || file === undefined) return;
		const found = findPhotoProblem(file);
		setProblem(found);
		if (found !== null) return;
		const data = new FormData();
		data.set("photo", file);
		change(() => savePhoto(data));
	}

	return (
		<div className="flex flex-col items-end gap-2">
			<div className="flex items-center gap-2">
				<Remove show={photo !== null} disabled={busy} onRemove={() => change(removePhoto)} />
				<input
					ref={input}
					type="file"
					accept={Object.keys(PHOTO_EXTENSIONS).join(",")}
					onChange={pick}
					className="hidden"
					aria-label={t("change")}
				/>
				<Tooltip content={t("change")}>
					<button
						type="button"
						aria-label={t("change")}
						data-track="change-photo"
						disabled={busy}
						onClick={() => input.current?.click()}
						className="group relative size-8 shrink-0 cursor-pointer overflow-hidden rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link disabled:cursor-default"
					>
						<Face photo={photo} />
						<PhotoOverlay busy={busy} />
					</button>
				</Tooltip>
			</div>
			<PhotoError problem={problem} />
		</div>
	);
}

/** The photo itself, or the empty profile while there is none. */
function Face({ photo }: { photo: string | null }) {
	const t = useTranslations("profile.photo");
	if (photo === null) return <EmptyAvatar size={PHOTO_PX} />;
	return (
		<Image
			src={assetUrl(photo)}
			alt={t("alt")}
			width={PHOTO_PX}
			height={PHOTO_PX}
			unoptimized
			className="size-8 object-cover"
		/>
	);
}

/**
 * Over the photo: a pencil on a darker photo while hovered or focused, and a spinner while it saves.
 * White on black whatever the theme, as it sits on a picture, not on one of our surfaces.
 */
function PhotoOverlay({ busy }: { busy: boolean }) {
	if (busy)
		return (
			<span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white">
				<Spinner className="size-4" />
			</span>
		);
	return (
		<span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
			<Pencil className="size-3.5" aria-hidden />
		</span>
	);
}

/** Removes the photo, back to the empty profile; only there while there is one. */
function Remove({
	show,
	disabled,
	onRemove,
}: {
	show: boolean;
	disabled: boolean;
	onRemove(): void;
}) {
	const t = useTranslations("profile.photo");
	if (!show) return null;
	return (
		<Button variant="ghost" track="remove-photo" disabled={disabled} onClick={onRemove}>
			{t("remove")}
		</Button>
	);
}

/** What went wrong with the last photo; nothing until then, as the row's hint says what it takes. */
function PhotoError({ problem }: { problem: Problem | null }) {
	const t = useTranslations("profile.photo");
	if (problem === null) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t(`errors.${problem}`)}
		</p>
	);
}
