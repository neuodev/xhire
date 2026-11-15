"use client";

import { safe } from "@xhire/common";
import { Pencil, Trash2 } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ChangeEvent, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { EmptyAvatar } from "@/components/applicants/avatar";
import { Button } from "@/components/common/button";
import { Spinner } from "@/components/common/spinner";
import { ToastAction } from "@/components/common/toaster";
import { Tooltip } from "@/components/common/tooltip";
import { removePhoto, savePhoto } from "@/server/photos";
import { findPhotoProblem, PHOTO_ACCEPT, type PhotoProblem, photoUrl } from "@/users/photo";

/** The photo's size, in pixels: DESIGN.md's 32px user avatar (size-8). */
const PHOTO_PX = 32;

/**
 * A change to the photo: what saves it, and the key of what its toast says when saving fails
 * outright (profile.photo.errors.*).
 */
type Change = { save: () => Promise<PhotoProblem | null>; failed: "failed" | "removeFailed" };

/**
 * The candidate's photo, at a settings row's end, as Linear's: the photo is the way to change it,
 * darkening under a pencil while hovered, with what it does in a tooltip; a bin beside it removes
 * it. A change saves at once (server/photos.ts), then the page is read again, which brings the new
 * `photo` (its key in our private bucket; null for none, shown as the empty profile, with no bin).
 * The row says what it takes, so only a file it can't take shows an error under it; saving that
 * fails outright says so in a toast whose Try again makes the same change.
 *
 *   (🗑) (◉)   hovered: ◉ darkened, ✎ over it, "Change photo" above it
 */
export function Photo({ photo }: { photo: string | null }) {
	const t = useTranslations("profile.photo");
	const router = useRouter();
	const input = useRef<HTMLInputElement>(null);
	const [busy, startTransition] = useTransition();
	const [problem, setProblem] = useState<PhotoProblem | null>(null);
	/** The id of the row's failure toast, so it shows once however often saving fails. */
	const toastId = useId();

	/** Makes the change, then reads the page again for the photo as it is now. */
	function apply(change: Change) {
		toast.dismiss(toastId);
		startTransition(async () => {
			const saved = await safe(change.save);
			if (saved.errored()) return showFailed(change);
			setProblem(saved.unwrap());
			router.refresh();
		});
	}

	/** Says the change failed, in the row's toast, whose Try again makes it again. */
	function showFailed(change: Change) {
		const retryButton = (
			<ToastAction track="retry-photo" onClick={() => apply(change)}>
				{t("retry")}
			</ToastAction>
		);
		toast.error(t(`errors.${change.failed}`), { id: toastId, action: retryButton });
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
		apply({ save: () => savePhoto(data), failed: "failed" });
	}

	return (
		<div className="flex flex-col items-end gap-2">
			<div className="flex items-center gap-2">
				<Remove
					show={photo !== null}
					disabled={busy}
					onRemove={() => apply({ save: removePhoto, failed: "removeFailed" })}
				/>
				<input
					ref={input}
					type="file"
					accept={PHOTO_ACCEPT}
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
			src={photoUrl(photo)}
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

/**
 * Removes the photo, back to the empty profile: a bin, with what it does in a tooltip, as a
 * secondary action is. Only there while there is a photo.
 */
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
		<Tooltip content={t("remove")}>
			<Button
				variant="ghost"
				size="icon"
				track="remove-photo"
				aria-label={t("remove")}
				disabled={disabled}
				onClick={onRemove}
			>
				<Trash2 className="size-4" aria-hidden />
			</Button>
		</Tooltip>
	);
}

/** What is wrong with the file picked; nothing until then, as the row's hint says what it takes. */
function PhotoError({ problem }: { problem: PhotoProblem | null }) {
	const t = useTranslations("profile.photo");
	if (problem === null) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t(`errors.${problem}`)}
		</p>
	);
}
