"use client";

import { type ApplicationId, type RepositoryFile, route, safe } from "@xhire/common";
import { useCallback, useEffect, useState } from "react";

import { downloadRepository } from "@/repository/download";

/** How the one download stands: `files` is null once it is known there is no repository. */
export type RepositoryDownload =
	| { kind: "downloading" }
	| { kind: "ready"; files: RepositoryFile[] | null }
	| { kind: "failed" };

/**
 * Downloads the application's repository as the page opens, before its lobby shows, once; `retry`
 * starts again after a failure. A download that a newer one replaced, or a page left, is ignored.
 * With no review to hold (`review` false: no plan, or one finished), nothing is downloaded, and
 * it is ready at once with no repository.
 */
export function useRepositoryDownload({
	applicationId,
	review,
}: {
	applicationId: ApplicationId;
	/** Whether the assessment review is still to hold (isReviewPending). */
	review: boolean;
}): {
	download: RepositoryDownload;
	retry: () => void;
} {
	const [download, setDownload] = useState<RepositoryDownload>(() => startDownload(review));
	const [attempt, setAttempt] = useState(0);
	const retry = useCallback(() => {
		setDownload({ kind: "downloading" });
		setAttempt((last) => last + 1);
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is what starts it again.
	useEffect(() => {
		if (!review) return;
		let current = true;
		const url = route("cTechnicalHead", { id: applicationId });
		void safe(downloadRepository(url)).then((result) => {
			if (!current) return;
			if (result.errored()) return setDownload({ kind: "failed" });
			setDownload({ kind: "ready", files: result.unwrap() });
		});
		return () => {
			current = false;
		};
	}, [applicationId, review, attempt]);

	return { download, retry };
}

/** How the download starts: under way for a review, ready with no repository otherwise. */
function startDownload(review: boolean): RepositoryDownload {
	if (review) return { kind: "downloading" };
	return { kind: "ready", files: null };
}
