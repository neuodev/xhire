"use client";

import { FolderGit2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { CheckItem } from "@/components/call/checklist";
import type { RepositoryDownload } from "@/components/call/repository/download";
import { Button } from "@/components/common/button";

/**
 * The lobby's check that the candidate's repository is here, as nothing is fetched during the call:
 * Join waits for it. Nothing for an interview with no repository to review.
 */
export function RepositoryCheck({
	download,
	retry,
}: {
	download: RepositoryDownload;
	retry: () => void;
}) {
	const t = useTranslations("call.repository");
	if (download.kind === "ready" && download.files === null) return null;
	return (
		<CheckItem
			icon={FolderGit2}
			label={t("check")}
			hint={t(download.kind)}
			done={download.kind === "ready"}
		>
			<RetryButton show={download.kind === "failed"} retry={retry} />
		</CheckItem>
	);
}

/** Downloads the repository again, after a download that failed. */
function RetryButton({ show, retry }: { show: boolean; retry: () => void }) {
	const t = useTranslations("call");
	if (!show) return null;
	return (
		<Button variant="secondary" track="repository-retry" onClick={retry}>
			{t("retry")}
		</Button>
	);
}
