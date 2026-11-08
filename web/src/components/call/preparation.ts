"use client";

import { type CodeLanguage, safe } from "@xhire/common";
import { useCallback, useEffect, useState } from "react";

import type { RepositoryDownload } from "@/components/call/repository/download";
import { loadModes, readNeededModes } from "@/editor/modes";

/**
 * What the technical interview fetches as it gets ready, beside the repository's download
 * (repository/download.ts), before its lobby shows (technical.tsx, preparing.tsx): the editors
 * with the colourings its code needs, and its question's images.
 */

/** The editors' chunk (editors.ts), as import() gives it. */
export type Editors = typeof import("@/components/call/editors");

/** How fetching the editors stands. */
export type EditorsLoad =
	| { kind: "loading" }
	| { kind: "ready"; editors: Editors }
	| { kind: "failed" };

/**
 * Fetches the editors' chunk and the colourings the interview's code needs (readNeededModes),
 * once the repository is here, as its files say which: those the files use and the one of the
 * language the candidate starts in; `reload` fetches them again after a failure. A fetch that a
 * newer one replaced, or a page left, is ignored.
 *
 *   repository of .ts and .md files, starting in Python → the chunk, typescript, python
 *   no repository, starting in Go                       → the chunk, go
 */
export function useEditors({
	download,
	language,
}: {
	/** The repository's download, whose files the colourings follow. */
	download: RepositoryDownload;
	/** The language the candidate's code opens in; null where no code is written. */
	language: CodeLanguage | null;
}): { load: EditorsLoad; reload: () => void } {
	const [load, setLoad] = useState<EditorsLoad>({ kind: "loading" });
	const [attempt, setAttempt] = useState(0);
	const reload = useCallback(() => {
		setLoad({ kind: "loading" });
		setAttempt((last) => last + 1);
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is what starts it again.
	useEffect(() => {
		if (download.kind !== "ready") return;
		let current = true;
		const modes = readNeededModes({ files: download.files, language });
		const fetched = safe(Promise.all([import("@/components/call/editors"), loadModes(modes)]));
		void fetched.then((result) => {
			if (!current) return;
			if (result.errored()) return setLoad({ kind: "failed" });
			const [editors] = result.unwrap();
			setLoad({ kind: "ready", editors });
		});
		return () => {
			current = false;
		};
	}, [download, language, attempt]);

	return { load, reload };
}

/**
 * Whether the question's images are in the browser's cache, fetched as the page opens, so the
 * question shows whole once its half comes; true at once for a question with none.
 */
export function useImages(urls: readonly string[]): boolean {
	const [ready, setReady] = useState(urls.length === 0);
	useEffect(() => {
		let current = true;
		void Promise.all(urls.map(fetchImage)).then(() => {
			if (current) setReady(true);
		});
		return () => {
			current = false;
		};
	}, [urls]);
	return ready;
}

/**
 * Fetches an image into the browser's cache, resolving once it is decoded or has failed: one that
 * fails shows its alt text in the question, and holds nothing up.
 */
async function fetchImage(url: string): Promise<void> {
	const image = new Image();
	image.src = url;
	await safe(image.decode());
}
