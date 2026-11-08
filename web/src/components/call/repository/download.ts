"use client";

import { type RepositoryFile, safe } from "@xhire/common";
import { useCallback, useEffect, useState } from "react";

import { downloadRepository } from "@/repository/download";

/**
 * How the one download stands: `files` is null when there is no review to hold, so no repository to
 * show; `missing` when there is one, but its repository is not there, which no retry brings back.
 *   review over, or no plan              → ready, files null (the call starts at the DSA question)
 *   review to hold, repository here      → ready, its files
 *   review to hold, repository not found → missing (the interview cannot start)
 *   review to hold, download failed      → failed (worth trying again)
 */
export type RepositoryDownload =
	| { kind: "downloading" }
	| { kind: "ready"; files: RepositoryFile[] | null }
	| { kind: "missing" }
	| { kind: "failed" };

/**
 * Downloads the repository at `url` as the page opens, before a call's lobby shows, once, even when
 * a hidden part shows again and its effects rerun; `retry` starts again after a failure. A
 * download that a newer one replaced, or a page left, is ignored. Not `wanted` (a call with no
 * review to hold: no plan, or one finished), nothing is downloaded, and it is ready at once with no
 * repository. Wanted, a repository that is not there is missing, as a review cannot be held
 * without it.
 */
export function useRepositoryDownload({
	url,
	wanted,
}: {
	url: string;
	/** Whether there is a reason to read it: false for a call with no assessment review to hold. */
	wanted: boolean;
}): {
	download: RepositoryDownload;
	retry: () => void;
} {
	const [download, setDownload] = useState<RepositoryDownload>(() => startDownload(wanted));
	const [attempt, setAttempt] = useState(0);
	const retry = useCallback(() => {
		setDownload({ kind: "downloading" });
		setAttempt((last) => last + 1);
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is what starts it again.
	useEffect(() => {
		if (download.kind !== "downloading") return;
		let current = true;
		void safe(downloadRepository(url)).then((result) => {
			if (!current) return;
			if (result.errored()) return setDownload({ kind: "failed" });
			const files = result.unwrap();
			if (files === null) return setDownload({ kind: "missing" });
			setDownload({ kind: "ready", files });
		});
		return () => {
			current = false;
		};
	}, [url, attempt]);

	return { download, retry };
}

/** How the download starts: under way when wanted, ready with no repository otherwise. */
function startDownload(wanted: boolean): RepositoryDownload {
	if (wanted) return { kind: "downloading" };
	return { kind: "ready", files: null };
}
