/**
 * The rendering sub-phase, of either interview: builds its final video once its call is over, and
 * records it. The heavy steps run on the engine-media queue (activities.ts, RENDERING), and pass
 * only keys:
 *
 *   awaitRecordings → planVideo → storeSlate → renderSegment, for each segment → renderAudio
 *   → composeVideo → saveVideo
 */
import { log } from "@temporalio/workflow";
import {
	type ApplicationId,
	type InterviewId,
	type InterviewKind,
	safe,
	storage,
} from "@xhire/common";

import {
	awaitRecordings,
	composeVideo,
	planVideo,
	renderAudio,
	renderSegment,
	saveVideo,
	storeSlate,
} from "@/workflows/application/activities";
import type { ApplicationState } from "@/workflows/application/state";

/**
 * Builds the video, and keeps its key. A recording still running at its time limit, as of an Egress
 * that died, is left out, so it costs only its own part. A call with no sound has none to build: its
 * timeline is empty, so nothing is rendered or saved.
 */
async function buildVideo({
	id,
	applicationId,
	folder,
}: {
	id: InterviewId;
	applicationId: ApplicationId;
	folder: string;
}): Promise<void> {
	const finished = await safe(awaitRecordings(id));
	if (finished.errored())
		log.warn("Building a final video with recordings running", { id, error: finished.error() });

	const segments = await planVideo(folder);
	if (segments === 0) return;
	await storeSlate({ applicationId, folder });

	/** Each on the container free for it, as none needs another's: 2 → segments 0 and 1. */
	await Promise.all(
		Array.from({ length: segments }, (_, index) => renderSegment({ folder, index })),
	);
	await renderAudio(folder);
	await composeVideo(folder);
	await saveVideo({ id, video: storage.applications.interviews.video.final(folder) });
}

/**
 * The rendering sub-phase: moves the candidate on whatever becomes of the video, as one that fails
 * must not stop their application. The failure is logged, and a run rebuilt from D1 tries again
 * (rebuild.ts).
 */
export async function renderInterviewVideo(
	state: ApplicationState,
	kind: InterviewKind,
): Promise<void> {
	const interview = state.interview;
	if (interview?.status !== "rendering") throw new Error("No interview is rendering");
	const id = interview.id;
	const applicationId = state.applicationId;
	const folder = storage.applications.interviews[kind].calls.folder(applicationId);
	const built = await safe(buildVideo({ id, applicationId, folder }));
	if (built.errored()) log.error("Could not build a final video", { id, error: built.error() });
	state.record("interview-rendered", {});
}
