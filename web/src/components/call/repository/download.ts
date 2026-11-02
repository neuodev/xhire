"use client";

import { route, safeAsync } from "@xhire/common";
import { useCallback, useEffect, useState } from "react";

import { downloadRepository } from "@/repository/download";
import type { RepositoryFile } from "@/repository/tar";

/** How the one download stands: `files` is null once it is known there is no repository. */
export type RepositoryDownload =
	| { kind: "downloading" }
	| { kind: "ready"; files: RepositoryFile[] | null }
	| { kind: "failed" };

/**
 * Downloads the application's repository as the page opens, in the lobby, once; `retry` starts again
 * after a failure. A download that a newer one replaced, or a page left, is ignored.
 */
export function useRepositoryDownload(applicationId: string): {
	download: RepositoryDownload;
	retry: () => void;
} {
	const [download, setDownload] = useState<RepositoryDownload>({ kind: "downloading" });
	const [attempt, setAttempt] = useState(0);
	const retry = useCallback(() => {
		setDownload({ kind: "downloading" });
		setAttempt((last) => last + 1);
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is what starts it again.
	useEffect(() => {
		let current = true;
		const url = route("cTechnicalHead", { id: applicationId });
		void safeAsync(() => downloadRepository(url)).then((result) => {
			if (!current) return;
			if (result.errored()) return setDownload({ kind: "failed" });
			setDownload({ kind: "ready", files: result.unwrap() });
		});
		return () => {
			current = false;
		};
	}, [applicationId, attempt]);

	return { download, retry };
}
