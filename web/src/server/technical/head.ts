import "server-only";

import { type ApplicationId, readTarball, storage } from "@xhire/common";

import { gunzip } from "@/repository/download";
import { readPreview } from "@/repository/preview";
import { findReadme } from "@/repository/workspace";
import { bucket } from "@/server/bucket";
import { notFound } from "@/server/cvs";

/** The README at the repository's root, as text; null with no archive, no README, or a binary one. */
export async function readReadme(applicationId: ApplicationId): Promise<string | null> {
	const archive = await bucket().get(storage.assessment.head(applicationId));
	if (archive === null) return null;
	const files = readTarball(await gunzip(new Response(archive.body)));
	const path = findReadme(files.map((file) => file.path));
	const readme = files.find((file) => file.path === path);
	if (readme === undefined) return null;
	const preview = readPreview(readme);
	return preview.kind === "text" ? preview.text : null;
}

/**
 * The repository's HEAD as the lobby downloads it: the .tar.gz as it is kept, never decompressed on
 * the way, so the browser unpacks it itself. Not found when the archive holds none.
 */
export async function respondWithHead(applicationId: ApplicationId): Promise<Response> {
	const file = await bucket().get(storage.applications.assessment.head(applicationId));
	if (file === null) return notFound();
	return new Response(file.body, {
		headers: {
			"Content-Type": "application/gzip",
			"Content-Length": String(file.size),
			"Cache-Control": "private, no-store",
			"X-Content-Type-Options": "nosniff",
		},
	});
}
