"use client";

import { Popover } from "@base-ui/react/popover";
import { safeAsync } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { type LibraryImage, searchImages } from "@/blog/images";
import { assetUrl } from "@/blog/posts";
import { Skeleton } from "@/components/common/skeleton";
import { ImagePicker, UploadProblem } from "@/components/posts/image";
import { listImages } from "@/server/posts";

/** What the library opens at: the caret where @image was typed, or the toolbar's button. */
export type LibraryAnchor = Element | { getBoundingClientRect(): DOMRect };

/** Keys for the placeholder tiles, which have no ids of their own. */
const TILES = ["one", "two", "three", "four", "five", "six"];

/**
 * The images the blog has, in a popover at `anchor` while `open`, to embed one again (onPick) or
 * upload another from the device (onUpload, spinning while `uploading`): a search box, focused,
 * filtering them by name as it is typed, and every image as a tile, newest first. The library is
 * read each time it opens, so an image just uploaded is in it. Escape or a click outside closes
 * it (onClose).
 */
export function ImageLibrary({
	open,
	anchor,
	uploading,
	problem,
	onPick,
	onUpload,
	onClose,
}: {
	open: boolean;
	anchor: LibraryAnchor | null;
	uploading: boolean;
	problem: string | null;
	onPick(image: LibraryImage): void;
	onUpload(file: File): void;
	onClose(): void;
}) {
	const t = useTranslations("admin.blog.editor.library");
	const search = useRef<HTMLInputElement>(null);
	const [query, setQuery] = useState("");
	const library = useLibrary(open);

	return (
		<Popover.Root
			open={open}
			onOpenChange={(next) => {
				if (!next) onClose();
			}}
		>
			<Popover.Portal>
				<Popover.Positioner
					anchor={anchor}
					side="bottom"
					align="start"
					sideOffset={6}
					className="z-50"
				>
					<Popover.Popup
						initialFocus={search}
						className="flex w-[26rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated shadow-float outline-none"
					>
						<Popover.Title className="sr-only">{t("title")}</Popover.Title>
						<div className="border-hairline border-b px-3">
							<input
								ref={search}
								aria-label={t("search")}
								placeholder={t("searchPlaceholder")}
								value={query}
								onChange={(event) => setQuery(event.target.value)}
								className="h-10 w-full bg-transparent text-body-md text-ink outline-none placeholder:text-faint"
							/>
						</div>
						<div className="max-h-80 overflow-y-auto p-2">
							<Images library={library} query={query} onPick={onPick} />
						</div>
						<div className="flex flex-col gap-1 border-hairline border-t px-3 py-2">
							<div>
								<ImagePicker
									label={t("upload")}
									track="upload-library-image"
									busy={uploading}
									onPick={onUpload}
								/>
							</div>
							<UploadProblem message={problem} />
						</div>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

/** The library as it stands: loading (null), failed to load, or its images. */
type Library = LibraryImage[] | "failed" | null;

/** Reads the library each time it opens. */
function useLibrary(open: boolean): Library {
	const [library, setLibrary] = useState<Library>(null);
	useEffect(() => {
		if (!open) return;
		let current = true;
		setLibrary(null);
		void safeAsync(listImages).then((listed) => {
			if (!current) return;
			setLibrary(listed.errored() ? "failed" : listed.unwrap());
		});
		return () => {
			current = false;
		};
	}, [open]);
	return library;
}

/** The images matching the search, as tiles; skeleton tiles while they load; a line otherwise. */
function Images({
	library,
	query,
	onPick,
}: {
	library: Library;
	query: string;
	onPick(image: LibraryImage): void;
}) {
	const t = useTranslations("admin.blog.editor.library");
	if (library === null)
		return (
			<ul aria-hidden className="grid grid-cols-3 gap-2">
				{TILES.map((tile) => (
					<TileSkeleton key={tile} />
				))}
			</ul>
		);
	if (library === "failed") return <Note text={t("failed")} error />;
	if (library.length === 0) return <Note text={t("empty")} />;
	const found = searchImages(library, query);
	if (found.length === 0) return <Note text={t("noMatches")} />;
	return (
		<ul className="grid grid-cols-3 gap-2">
			{found.map((image) => (
				<Tile key={image.key} image={image} onPick={() => onPick(image)} />
			))}
		</ul>
	);
}

/** An image to embed: its thumbnail, and its name under it. */
function Tile({ image, onPick }: { image: LibraryImage; onPick(): void }) {
	return (
		<li>
			<button
				type="button"
				title={image.name}
				data-track="embed-library-image"
				onClick={onPick}
				className="flex w-full flex-col gap-1 rounded-sm p-1 text-start hover:bg-hairline-soft focus-visible:outline-2 focus-visible:outline-link"
			>
				<Thumbnail imageKey={image.key} />
				<span dir="auto" className="truncate text-body-sm text-body">
					{image.name}
				</span>
			</button>
		</li>
	);
}

/** An image, cropped to a tile, its name beside it saying what it is. */
function Thumbnail({ imageKey }: { imageKey: string }) {
	return (
		// biome-ignore lint/performance/noImgElement: xhire-assets' images, which next/image does not optimise on Workers.
		<img
			src={assetUrl(imageKey)}
			alt=""
			loading="lazy"
			className="aspect-[4/3] w-full rounded-sm border border-hairline object-cover"
		/>
	);
}

function TileSkeleton() {
	return (
		<li className="flex flex-col gap-1 p-1">
			<Skeleton className="aspect-[4/3] w-full" />
			<Skeleton className="h-3 w-3/4" />
		</li>
	);
}

/** A line in place of the tiles: none yet, none matching, or the library failing to load. */
function Note({ text, error }: { text: string; error?: boolean }) {
	return (
		<p
			data-error={error === true}
			className="px-1 py-6 text-center text-body-sm text-mute data-[error=true]:text-error"
		>
			{text}
		</p>
	);
}
