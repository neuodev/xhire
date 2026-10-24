"use client";

import { safeAsync } from "@xhire/common";
import { ImageUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ChangeEvent, type RefObject, useId, useRef, useState } from "react";

import { IMAGE_TYPES, type ImageProblem, imageProblem } from "@/blog/images";
import { assetUrl } from "@/blog/posts";
import { Button } from "@/components/common/button";
import { uploadImage } from "@/server/posts";

/** Each problem's message, under admin.blog.editor. */
const PROBLEMS: Record<ImageProblem | "failed", string> = {
	"image-type": "imageType",
	"image-size": "imageSize",
	failed: "uploadFailed",
};

/**
 * Uploads an image for the post to xhire-assets, from a file picked with the button, checked
 * here first (imageProblem) and on the server again, and gives its key (onUpload). The button
 * spins while the file goes up; a problem shows under it. Nothing uploads while the post has no
 * id yet (`postId` null, a new post not saved yet): its button is disabled until it has one.
 */
export function useImageUpload({
	postId,
	onUpload,
}: {
	postId: string | null;
	onUpload(key: string): void;
}): {
	busy: boolean;
	problem: string | null;
	pick(): void;
	input: {
		ref: RefObject<HTMLInputElement | null>;
		onChange(event: ChangeEvent<HTMLInputElement>): void;
	};
} {
	const t = useTranslations("admin.blog.editor");
	const ref = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);

	async function upload(file: File) {
		if (postId === null) return;
		const local = imageProblem(file);
		if (local !== null) return setProblem(t(PROBLEMS[local]));
		setProblem(null);
		setBusy(true);
		const data = new FormData();
		data.set("postId", postId);
		data.set("image", file);
		const uploaded = await safeAsync(() => uploadImage(data));
		setBusy(false);
		if (uploaded.errored()) return setProblem(t(PROBLEMS.failed));
		const answer = uploaded.unwrap();
		if (typeof answer === "string") return setProblem(t(PROBLEMS[answer]));
		onUpload(answer.key);
	}

	function onChange(event: ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.item(0);
		// The same file may be picked again after a failure.
		event.target.value = "";
		if (file === null || file === undefined) return;
		void upload(file);
	}

	return { busy, problem, pick: () => ref.current?.click(), input: { ref, onChange } };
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
	postId: string | null;
	image: string | null;
	onChange(key: string): void;
}) {
	const t = useTranslations("admin.blog.editor");
	const id = useId();
	const upload = useImageUpload({ postId, onUpload: onChange });
	const label = image === null ? t("upload") : t("replace");

	return (
		<div className="flex flex-col gap-2">
			<span id={id} className="text-body-sm text-mute">
				{t("image")}
			</span>
			<Preview image={image} />
			<div>
				<Button
					variant="ghost"
					track="upload-post-image"
					busy={upload.busy}
					disabled={postId === null}
					aria-describedby={id}
					onClick={upload.pick}
					className="-ms-3"
				>
					<ImageUp className="size-4" aria-hidden />
					{label}
				</Button>
				<input
					ref={upload.input.ref}
					type="file"
					accept={Object.keys(IMAGE_TYPES).join(",")}
					hidden
					onChange={upload.input.onChange}
				/>
			</div>
			<Problem message={upload.problem} />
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

function Problem({ message }: { message: string | null }) {
	if (message === null) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{message}
		</p>
	);
}
