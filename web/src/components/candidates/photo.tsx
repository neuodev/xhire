"use client";

import { useUser } from "@clerk/nextjs";
import { safeAsync } from "@xhire/common";
import { Pencil } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { type ChangeEvent, useRef, useState } from "react";

import { Button } from "@/components/common/button";
import { Skeleton } from "@/components/common/skeleton";
import { Spinner } from "@/components/common/spinner";
import { Tooltip } from "@/components/common/tooltip";

/** The image types Clerk takes for a profile photo, and its size limit. */
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
/** Clerk's size limit for a profile photo. */
const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

/** What can go wrong with a photo, as the key of its message (profile.photo.errors.*). */
type PhotoProblem = "type" | "size" | "failed";

/**
 * What is wrong with a picked file, or null when Clerk can take it: a JPG, PNG or WebP of up to
 * 10 MB. A 12 MB JPG is "size", a PDF of any size is "type".
 */
function findPhotoProblem(file: File): PhotoProblem | null {
	if (!PHOTO_TYPES.includes(file.type)) return "type";
	if (file.size > PHOTO_MAX_BYTES) return "size";
	return null;
}

/** The photo's size, in pixels: DESIGN.md's 32px user avatar (size-8). */
const PHOTO_PX = 32;

/**
 * The candidate's photo from their Clerk account, at a settings row's end, as Linear's: the photo is
 * the way to change it, darkening under a pencil while hovered, with what it does in a tooltip. It
 * saves at once, straight to Clerk from the browser, apart from the profile form's save, so the user
 * menu shows it too. An account without a photo shows Clerk's default avatar, and no "Remove". The
 * row says what it takes, so only an error shows under it.
 *
 *   (Remove photo) (◉)   hovered: ◉ darkened, ✎ over it, "Change photo" above it
 */
export function Photo() {
	const t = useTranslations("profile.photo");
	const { isLoaded, user } = useUser();
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<PhotoProblem | null>(null);

	if (!isLoaded || user === null || user === undefined) return <PhotoSkeleton />;
	const account = user;

	/**
	 * Sets the photo to `file`, or removes it for null, then reads the account again for the new
	 * image's URL.
	 */
	async function save(file: File | null) {
		setBusy(true);
		const saved = await safeAsync(async () => {
			await account.setProfileImage({ file });
			await account.reload();
		});
		setBusy(false);
		setProblem(saved.errored() ? "failed" : null);
	}

	/** Takes the file picked, saving it if Clerk can; the same one can be picked again after. */
	function pick(event: ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.item(0);
		event.target.value = "";
		if (file === null || file === undefined) return;
		const found = findPhotoProblem(file);
		setProblem(found);
		if (found === null) void save(file);
	}

	return (
		<div className="flex flex-col items-end gap-2">
			<div className="flex items-center gap-2">
				<Remove show={account.hasImage} disabled={busy} onRemove={() => void save(null)} />
				<input
					ref={input}
					type="file"
					accept={PHOTO_TYPES.join(",")}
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
						<Image
							src={account.imageUrl}
							alt={t("alt")}
							width={PHOTO_PX}
							height={PHOTO_PX}
							unoptimized
							className="size-8 object-cover"
						/>
						<PhotoOverlay busy={busy} />
					</button>
				</Tooltip>
			</div>
			<PhotoError problem={problem} />
		</div>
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

/** Removes the photo, back to Clerk's default avatar; only there while there is one. */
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
function PhotoError({ problem }: { problem: PhotoProblem | null }) {
	const t = useTranslations("profile.photo");
	if (problem === null) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t(`errors.${problem}`)}
		</p>
	);
}

/** The photo's shape while Clerk loads the account: a round photo. */
function PhotoSkeleton() {
	const t = useTranslations("profile.photo");
	return (
		<div role="status">
			<span className="sr-only">{t("loading")}</span>
			<Skeleton className="size-8 rounded-full" />
		</div>
	);
}
