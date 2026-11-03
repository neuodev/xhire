"use client";

import { type PostId, safeAsync } from "@xhire/common";
import { ImageUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";

import { IMAGE_TYPES, type ImageProblem, imageProblem } from "@/blog/images";
import { assetUrl } from "@/blog/posts";
import { Button } from "@/components/common/button";
import { uploadImage } from "@/server/posts";

/** Each problem's message, under admin.blog.editor. */
const PROBLEMS: Record<ImageProblem | "failed" | "unsaved", string> = {
	"image-type": "imageType",
	"image-size": "imageSize",
	failed: "uploadFailed",
	unsaved: "uploadUnsaved",
};

/** An image upload's state, and the upload itself. */
export type ImageUpload = {
	busy: boolean;
	/** What went wrong with the last upload, in the page's language; null when nothing did. */
	problem: string | null;
	/** Uploads the file and gives its key in xhire-assets; null when it could not (see problem). */
	upload(file: File): Promise<string | null>;
};

/**
 * Uploads images for the post to xhire-assets, each checked here first (imageProblem) and on the
 * server again. Nothing uploads while the post has no id yet (`postId` null: a new post with
 * nothing written in it), as an image is stored in its post's folder.
 */
export function useImageUpload(postId: PostId | null): ImageUpload {
	const t = useTranslations("admin.blog.editor");
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);

	async function upload(file: File): Promise<string | null> {
		if (postId === null) {
			setProblem(t(PROBLEMS.unsaved));
			return null;
		}
		const found = imageProblem(file);
		if (found !== null) {
			setProblem(t(PROBLEMS[found]));
			return null;
		}
		setProblem(null);
		setBusy(true);
		const data = new FormData();
		data.set("postId", postId);
		data.set("image", file);
		const uploaded = await safeAsync(() => uploadImage(data));
		setBusy(false);
		if (uploaded.errored()) {
			setProblem(t(PROBLEMS.failed));
			return null;
		}
		const answer = uploaded.unwrap();
		if (typeof answer === "string") {
			setProblem(t(PROBLEMS[answer]));
			return null;
		}
		return answer.key;
	}

	return { busy, problem, upload };
}

/**
 * A quiet button picking an image from the device, through a hidden file input that takes the
 * image types a post does, and handing it over (onPick). It spins while `busy`.
 */
export function ImagePicker({
	label,
	track,
	busy,
	disabled,
	describedBy,
	onPick,
}: {
	label: string;
	track: string;
	busy: boolean;
	disabled?: boolean;
	describedBy?: string;
	onPick(file: File): void;
}) {
	const input = useRef<HTMLInputElement>(null);
	return (
		<>
			<Button
				variant="ghost"
				track={track}
				busy={busy}
				disabled={disabled}
				aria-describedby={describedBy}
				onClick={() => input.current?.click()}
				className="-ms-3"
			>
				<ImageUp className="size-4" aria-hidden />
				{label}
			</Button>
			<input
				ref={input}
				type="file"
				accept={Object.keys(IMAGE_TYPES).join(",")}
				hidden
				onChange={(event) => {
					const file = event.target.files?.item(0);
					// The same file may be picked again after a failure.
					event.target.value = "";
					if (file !== null && file !== undefined) onPick(file);
				}}
			/>
		</>
	);
}

/**
 * A language's preview image, in the editor's properties: its label, the image as its card crops
 * it (40:21), and the quiet button uploading one, or another in its place. `postId` is null on
 * the new post page before its first save, when there is nowhere to upload to yet: the button
 * waits for it.
 */
export function PreviewImage({
	postId,
	image,
	onChange,
}: {
	postId: PostId | null;
	image: string | null;
	onChange(key: string): void;
}) {
	const t = useTranslations("admin.blog.editor");
	const id = useId();
	const { busy, problem, upload } = useImageUpload(postId);
	const label = image === null ? t("upload") : t("replace");

	async function pick(file: File) {
		const key = await upload(file);
		if (key !== null) onChange(key);
	}

	return (
		<div className="flex flex-col gap-2">
			<span id={id} className="text-body-sm text-mute">
				{t("image")}
			</span>
			<Preview image={image} />
			<div>
				<ImagePicker
					label={label}
					track="upload-post-image"
					busy={busy}
					disabled={postId === null}
					describedBy={id}
					onPick={(file) => void pick(file)}
				/>
			</div>
			<UploadProblem message={problem} />
			<p className="text-body-sm text-faint">{t("imageHint")}</p>
		</div>
	);
}

/** The image as its card shows it; nothing until one is uploaded. */
function Preview({ image }: { image: string | null }) {
	if (image === null) return null;
	return (
		// biome-ignore lint/performance/noImgElement: xhire-assets' images, which next/image does not optimise on Workers.
		<img
			src={assetUrl(image)}
			alt=""
			className="aspect-[40/21] w-full rounded-md border border-hairline object-cover"
		/>
	);
}

/** What went wrong with the last upload; nothing when nothing did. */
export function UploadProblem({ message }: { message: string | null }) {
	if (message === null) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{message}
		</p>
	);
}
