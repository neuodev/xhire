"use client";

import { useUser } from "@clerk/nextjs";
import { safeAsync } from "@xhire/common";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { type ChangeEvent, useRef, useState } from "react";

import { Button } from "@/components/common/button";
import { Skeleton } from "@/components/common/skeleton";

/** The image types Clerk takes for a profile photo, and its size limit. */
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
/** Clerk's size limit for a profile photo. */
const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

/** What can go wrong with a photo, as the key of its message (profile.photo.errors.*). */
type PhotoError = "type" | "size" | "failed";

/**
 * What is wrong with a picked file, or null when Clerk can take it: a JPG, PNG or WebP of up to
 * 10 MB. A 12 MB JPG is "size", a PDF of any size is "type".
 */
function photoError(file: File): PhotoError | null {
	if (!PHOTO_TYPES.includes(file.type)) return "type";
	if (file.size > PHOTO_MAX_BYTES) return "size";
	return null;
}

/**
 * How the photo lays itself out:
 *   form → onboarding's: a 64px photo beside its buttons, what it takes under them;
 *   row  → at a settings row's end on the profile page: a 32px photo beside its buttons, the row
 *          saying what it takes, so only an error shows under them.
 */
type PhotoLook = "form" | "row";

/** The photo's size in each look, in pixels, and its classes (64 → size-16, 32 → size-8). */
const PHOTO_SIZES: Record<PhotoLook, { px: number; className: string }> = {
	form: { px: 64, className: "size-16" },
	row: { px: 32, className: "size-8" },
};

/**
 * The candidate's photo from their Clerk account, which they change or remove here. It saves at
 * once, straight to Clerk from the browser, apart from the profile form's save, so the user menu
 * shows it too. An account without a photo shows Clerk's default avatar, and no "Remove".
 */
export function Photo({ look }: { look: PhotoLook }) {
	const t = useTranslations("profile.photo");
	const { isLoaded, user } = useUser();
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<PhotoError | null>(null);

	if (!isLoaded || user === null || user === undefined) return <PhotoSkeleton look={look} />;
	const account = user;
	const size = PHOTO_SIZES[look];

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
		const found = photoError(file);
		setProblem(found);
		if (found === null) void save(file);
	}

	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-center gap-3">
				<Image
					src={account.imageUrl}
					alt={t("alt")}
					width={size.px}
					height={size.px}
					unoptimized
					className={`${size.className} shrink-0 rounded-full border border-hairline object-cover`}
				/>
				<div className="flex flex-wrap items-center gap-2">
					<input
						ref={input}
						type="file"
						accept={PHOTO_TYPES.join(",")}
						onChange={pick}
						className="hidden"
						aria-label={t("change")}
					/>
					<Button
						variant="secondary"
						track="change-photo"
						disabled={busy}
						onClick={() => input.current?.click()}
					>
						{t("change")}
					</Button>
					<Remove show={account.hasImage} disabled={busy} onRemove={() => void save(null)} />
				</div>
			</div>
			<PhotoMessage problem={problem} look={look} />
		</div>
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

/**
 * What went wrong with the last photo; until then, what the photo takes in the form, and nothing
 * in a row, whose hint says it.
 */
function PhotoMessage({ problem, look }: { problem: PhotoError | null; look: PhotoLook }) {
	const t = useTranslations("profile.photo");
	if (problem === null && look === "row") return null;
	if (problem === null) return <p className="text-body-sm text-mute">{t("hint")}</p>;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t(`errors.${problem}`)}
		</p>
	);
}

/**
 * The photo's shape while Clerk loads the account: a round photo and a pill button. Their radii
 * override the skeleton's own with `!`, since its classes are joined, not merged.
 */
function PhotoSkeleton({ look }: { look: PhotoLook }) {
	const t = useTranslations("profile.photo");
	return (
		<div role="status" className="flex items-center gap-3">
			<span className="sr-only">{t("loading")}</span>
			<Skeleton className={`${PHOTO_SIZES[look].className} rounded-full!`} />
			<Skeleton className="h-7 w-28 rounded-pill!" />
		</div>
	);
}
