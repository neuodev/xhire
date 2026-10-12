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
 * The candidate's photo from their Clerk account, which they change or remove here. It saves at
 * once, straight to Clerk from the browser, apart from the profile form's save, so the user menu
 * shows it too. An account without a photo shows Clerk's default avatar, and no "Remove".
 */
export function Photo() {
	const t = useTranslations("profile.photo");
	const { isLoaded, user } = useUser();
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<PhotoError | null>(null);

	if (!isLoaded || user === null || user === undefined) return <PhotoSkeleton />;
	const account = user;

	// Sets the photo to `file`, or removes it for null, then reads the account again for the
	// new image's URL.
	async function save(file: File | null) {
		setBusy(true);
		const saved = await safeAsync(async () => {
			await account.setProfileImage({ file });
			await account.reload();
		});
		setBusy(false);
		setProblem(saved.errored() ? "failed" : null);
	}

	function pick(event: ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.item(0);
		// The same file can be picked again after a failure.
		event.target.value = "";
		if (file === null || file === undefined) return;
		const found = photoError(file);
		setProblem(found);
		if (found === null) void save(file);
	}

	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-center gap-4">
				<Image
					src={account.imageUrl}
					alt={t("alt")}
					width={64}
					height={64}
					unoptimized
					className="size-16 shrink-0 rounded-full border border-hairline object-cover"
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
			<PhotoMessage problem={problem} />
		</div>
	);
}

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

/** What the photo takes, or what went wrong with the last one. */
function PhotoMessage({ problem }: { problem: PhotoError | null }) {
	const t = useTranslations("profile.photo");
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
function PhotoSkeleton() {
	const t = useTranslations("profile.photo");
	return (
		<div role="status" className="flex items-center gap-4">
			<span className="sr-only">{t("loading")}</span>
			<Skeleton className="size-16 rounded-full!" />
			<Skeleton className="h-8 w-28 rounded-pill!" />
		</div>
	);
}
