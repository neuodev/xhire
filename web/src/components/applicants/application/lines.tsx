"use client";

import type { QuestionCode } from "@xhire/db/schemas";

import { anchorOf, excerptOf } from "@/applications/interview";
import {
	type RepositoryDownload,
	useRepositoryDownload,
} from "@/components/call/repository/download";
import { Skeleton } from "@/components/common/skeleton";
import { ViewedCode } from "@/editor/block";
import { languageOf } from "@/editor/code";
import { readExtension, readPreview } from "@/repository/preview";

/**
 * The lines of the submitted repository a question asked about, under where they are, filling the
 * card the question is in. Read in the browser once a question opens, so the server never unpacks a
 * repository to draw the page. Code reads left to right in Arabic too.
 *
 *   src/limiter.ts:42-67
 *   42  if (bucket.tokens > 0) …
 */
export function AskedLines({ code, url }: { code: QuestionCode; url: string }) {
	const { download } = useRepositoryDownload({ url, wanted: true });
	return (
		<div dir="ltr" className="flex flex-col border-t-[0.5px] border-card-ring">
			<p className="ps-10.5 pe-4 pt-2 text-body-sm text-mute last:pb-3">{anchorOf(code)}</p>
			<Excerpt code={code} download={download} />
		</div>
	);
}

/** The lines once they are here; only where they are when the file cannot give them. */
function Excerpt({ code, download }: { code: QuestionCode; download: RepositoryDownload }) {
	if (download.kind === "downloading") return <Skeleton className="m-4 h-16 rounded-md" />;
	if (download.kind === "failed" || download.files === null) return null;
	const file = download.files.find((candidate) => candidate.path === code.path);
	if (file === undefined) return null;
	const preview = readPreview(file);
	if (preview.kind !== "text") return null;
	const lines = excerptOf(preview.text, code);
	if (lines === "") return null;
	return (
		<ViewedCode
			code={lines}
			language={languageOf(readExtension(code.path))}
			start={code.from}
			bare
		/>
	);
}
