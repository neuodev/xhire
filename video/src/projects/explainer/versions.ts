import type { VersionProps } from "@/projects/explainer/format";

/**
 * Every version of the explainer Studio lists, each in its own folder: the film, then each of
 * its scenes on its own (explainer-portrait-dark, explainer-portrait-dark-flood…).
 *
 * To add a version, add a line; to drop one, delete its line. `format` is landscape (1920x1080)
 * or portrait (1080x1920), `theme` light or dark, `language` ar (Arabic, right to left) or en
 * (English, left to right). The id names the folder and every composition in it, so keep it
 * kebab-case and unique. Any composition's theme, format and language can also be switched for
 * a moment in Studio's props panel, without touching this file; the length follows the
 * language only through this list.
 */
export const versions: ({ id: string } & VersionProps)[] = [
	{ id: "explainer", format: "landscape", theme: "light", language: "ar" },
	{ id: "explainer-dark", format: "landscape", theme: "dark", language: "ar" },
	{ id: "explainer-portrait", format: "portrait", theme: "light", language: "ar" },
	{ id: "explainer-portrait-dark", format: "portrait", theme: "dark", language: "ar" },
	{ id: "explainer-en", format: "landscape", theme: "light", language: "en" },
	{ id: "explainer-en-dark", format: "landscape", theme: "dark", language: "en" },
	{ id: "explainer-en-portrait", format: "portrait", theme: "light", language: "en" },
	{ id: "explainer-en-portrait-dark", format: "portrait", theme: "dark", language: "en" },
];
