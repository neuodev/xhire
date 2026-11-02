import type { RepositoryFile } from "@/repository/tar";

/** How the call shows a file of the repository, decided from its name and bytes alone. */

/**
 * The largest file the call shows, in bytes: 5,000,000. One past it shows its name and size only, as
 * laying out a generated file of megabytes would stall a call the candidate is talking in.
 */
export const PREVIEW_BYTES = 5_000_000;

/** The images the call shows as images, by extension, with the type a Blob needs to draw them. */
const IMAGE_TYPES: Record<string, string> = {
	avif: "image/avif",
	gif: "image/gif",
	ico: "image/x-icon",
	jpeg: "image/jpeg",
	jpg: "image/jpeg",
	png: "image/png",
	svg: "image/svg+xml",
	webp: "image/webp",
};

/** How far into a file a NUL byte marks it binary, in bytes, as git itself looks. */
const BINARY_PROBE_BYTES = 8000;

/** How the call shows a file: as text, as an image of a type, or by its name and size only. */
export type Preview =
	| { kind: "text"; text: string }
	| { kind: "image"; type: string }
	| { kind: "too-large" }
	| { kind: "binary" };

/** A path's extension, lower case; empty for none: "src/Logo.PNG" → "png", "Makefile" → "". */
export function readExtension(path: string): string {
	const name = path.slice(path.lastIndexOf("/") + 1);
	const dot = name.lastIndexOf(".");
	if (dot === -1) return "";
	return name.slice(dot + 1).toLowerCase();
}

/**
 * How the call shows this file:
 *   a 6,000,000-byte file  → too-large, whatever it is
 *   logo.svg               → image/svg+xml, drawn by an <img>, where its scripts cannot run
 *   a file with a NUL byte → binary
 *   anything else          → its text
 */
export function readPreview(file: RepositoryFile): Preview {
	if (file.bytes.length > PREVIEW_BYTES) return { kind: "too-large" };
	const type = IMAGE_TYPES[readExtension(file.path)];
	if (type !== undefined) return { kind: "image", type };
	if (file.bytes.subarray(0, BINARY_PROBE_BYTES).includes(0)) return { kind: "binary" };
	return { kind: "text", text: new TextDecoder().decode(file.bytes) };
}
