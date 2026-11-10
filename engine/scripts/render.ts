/**
 * Development only: builds an interview's final video from its recordings in the local bucket, by the
 * activities the application workflow runs, keeps its key on the interview's row, and saves a copy to
 * watch. Needs r2dev and ffmpeg.
 *
 *   pnpm engine render -- 10aa2cf9-2590-4faa-84c1-f41893324b2d technical
 *
 * The copy lands in tmp/videos/<application id>-<kind>.mp4 at the repository's root.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { MockActivityEnvironment } from "@temporalio/testing";
import { ApplicationIdSchema, INTERVIEW_KINDS, storage } from "@xhire/common";
import { models } from "@xhire/db/node";
import { z } from "zod";

import {
	composeVideo,
	planVideo,
	renderAudio,
	renderSegment,
	storeSlate,
} from "@/activities/video";
import { downloadObject } from "@/clients/r2";
import { connectDb } from "@/database";

/** What the script takes: the application, and which of its interviews. */
const ArgumentsSchema = z.tuple([ApplicationIdSchema, z.enum(INTERVIEW_KINDS)]);

/** How many segments render at once, each taking several cores. */
const CONCURRENCY = 6;

/** Runs an activity as a worker would. */
function runActivity<A extends unknown[], R>(
	activity: (...args: A) => Promise<R>,
	...args: A
): Promise<R> {
	return new MockActivityEnvironment().run(activity, ...args);
}

/** Renders the segments, CONCURRENCY at a time: 8 → segments 0 to 5, then 6 and 7. */
async function renderSegments(folder: string, segments: number): Promise<void> {
	for (let start = 0; start < segments; start += CONCURRENCY) {
		const end = Math.min(start + CONCURRENCY, segments);
		await Promise.all(
			Array.from({ length: end - start }, (_, offset) =>
				runActivity(renderSegment, { folder, index: start + offset }),
			),
		);
		console.log(`Rendered ${end} of ${segments} segments`);
	}
}

/** The interview to render, and where its bucket folder and its copy are. */
const [applicationId, kind] = ArgumentsSchema.parse(process.argv.slice(2));
const folder = storage.applications.interviews[kind].calls.folder(applicationId);
const videos = join(import.meta.dirname, "../../tmp/videos");
const file = join(videos, `${applicationId}-${kind}.mp4`);
const key = storage.applications.interviews.video.final(folder);

/** The row that keeps the video's key: checked first, so a wrong id renders nothing. */
connectDb();
const interview = await models.interviews.readByKind({ applicationId, kind });
if (interview === null) throw new Error(`${applicationId} has no ${kind} interview`);

/** The plan: a folder with no sound has nothing to render. */
const segments = await runActivity(planVideo, folder);
if (segments === 0) throw new Error(`No recordings to render in ${folder}`);

/** The video, in the bucket beside its recordings, the row told where it is, then the copy. */
await runActivity(storeSlate, { applicationId, folder });
await renderSegments(folder, segments);
await runActivity(renderAudio, folder);
await runActivity(composeVideo, folder);
await models.interviews.saveVideo({ id: interview.id, video: key });
await mkdir(videos, { recursive: true });
await downloadObject({ key, file });
console.log(`Saved ${file}`);
