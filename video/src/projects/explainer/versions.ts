import type { VersionProps } from "@/projects/explainer/format";

// Every version of the explainer Studio lists, each in its own folder: the film, then each of
// its scenes on its own (explainer-portrait-dark, explainer-portrait-dark-flood…).
//
// To add a version, add a line; to drop one, delete its line. `format` is landscape (1920x1080)
// or portrait (1080x1920), `theme` light or dark. The id names the folder and every composition
// in it, so keep it kebab-case and unique. Any composition's theme and format can also be
// switched for a moment in Studio's props panel, without touching this file.
export const versions: ({ id: string } & VersionProps)[] = [
	{ id: "explainer", format: "landscape", theme: "light" },
	{ id: "explainer-dark", format: "landscape", theme: "dark" },
	{ id: "explainer-portrait", format: "portrait", theme: "light" },
	{ id: "explainer-portrait-dark", format: "portrait", theme: "dark" },
];
