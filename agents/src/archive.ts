/**
 * Each call's record in the bucket, for debugging, in every environment: the last request the
 * agent sent Claude, as it was sent, and the transcript, with the tool calls between its lines.
 * One folder per interview, under its application, beside everything else the application keeps:
 *
 *   applications/<application id>/interviews/<kind>/calls/request-<room sid>.json      the last request
 *   applications/<application id>/interviews/<kind>/calls/transcript-<room sid>.json   the call so far
 *   applications/<application id>/interviews/<kind>/calls/editor-<room sid>.json       where they looked
 *
 * <kind> is the interview's, `screening` or `technical`. A playground test call belongs to no
 * application, so its files go in a folder of its own, by the same names (buildCallFolder):
 *
 *   playground/calls/<call id>/request-<room sid>.json
 *
 * The interview has one room (its id), but LiveKit gives each instance of it a sid of its own
 * (RM_…): the room closes once the call ends, and the candidate joining again opens a new one, so
 * each call's request and transcript are files of their own, beside the last call's and never over
 * them. Within a call, every request carries the whole conversation before it, so the last one
 * holds what the ones before did, and each replaces the one before; what is lost is only what a
 * single request adds (the clock, a reply dropped as the candidate went on). A request is stored as
 * it is sent, so one that fails is kept as well as one that answers; its upload does not hold the
 * request up, as the agent's reply would wait on it.
 * The transcript is written again as each line is added, so it is there while the call goes on.
 * A file uploads one version at a time, and a version not yet started gives way to a newer one,
 * so the newest is the one stored and no stale one is sent. A file that fails to store is logged
 * and the call goes on: the interview matters more than its record.
 */
import { log } from "@livekit/agents";
import {
	type AgentMetadata,
	type ApplicationId,
	BUCKET_BY_DEPLOYMENT,
	type BucketName,
	type CallRecord,
	type CallTask,
	type Deployment,
	type PlaygroundCallId,
	safe,
	storage,
} from "@xhire/common";

import { putObject } from "@/bucket";

/** The kind of interview each call task holds, as its folder names it: technical-interview → technical. */
const KIND_BY_TASK = {
	"screening-interview": "screening",
	"technical-interview": "technical",
} as const satisfies Record<CallTask, string>;

/** A JSON file's content type. */
const JSON_TYPE = "application/json";

/** What a call archives: its last request to Claude, and the transcript so far. */
export type Archive = {
	/** Stores the request, `body` as it is sent, over the one before. */
	storeRequest(body: string): void;
	/** Stores the transcript, over the one before. */
	storeTranscript(history: object): void;
	/** Stores where the candidate went in their repository so far, over the list before. */
	storeEditorMoves(moves: readonly object[]): void;
};

/**
 * A call's folder: the bucket it is in, its deployment's, and its keys, its application's or its
 * test call's already given.
 */
export type CallFolder = {
	/** The call's deployment's bucket (BUCKET_BY_DEPLOYMENT): xhire, or xhire-preview. */
	bucket: BucketName;
	/** A record written again as the call goes on, by its room's sid: …/calls/transcript-RM_9kFi.json */
	record: (record: CallRecord, room: string) => string;
	/** Both voices, mixed, as Egress names them: …/calls/audio-{utc} */
	audio: () => string;
	/** The candidate's camera, as Egress names it: …/calls/camera-TR_1-{utc} */
	camera: (track: string) => string;
};

/**
 * The folder of an interview's calls, by the task the call is (storage in @xhire/common), in its
 * deployment's bucket:
 *   buildInterviewFolder({ applicationId: "0b6f…", task: "screening-interview", deployment: "preview" })
 *   → bucket xhire-preview; .record("transcript", "RM_9kFi")
 *     → applications/0b6f…/interviews/screening/calls/transcript-RM_9kFi.json
 */
export function buildInterviewFolder({
	applicationId,
	task,
	deployment,
}: {
	applicationId: ApplicationId;
	task: CallTask;
	deployment: Deployment;
}): CallFolder {
	const calls = storage.applications.interviews[KIND_BY_TASK[task]].calls;
	return {
		bucket: BUCKET_BY_DEPLOYMENT[deployment],
		record: (record, room) => calls.record(applicationId, record, room),
		audio: () => calls.audio(applicationId),
		camera: (track) => calls.camera(applicationId, track),
	};
}

/**
 * The folder of a playground test call, which belongs to no application (storage.playground), in
 * its deployment's bucket:
 *   buildPlaygroundFolder({ callId: "5d1c…", deployment: "main" })
 *   → bucket xhire; .record("transcript", "RM_9kFi") → playground/calls/5d1c…/transcript-RM_9kFi.json
 */
export function buildPlaygroundFolder({
	callId,
	deployment,
}: {
	callId: PlaygroundCallId;
	deployment: Deployment;
}): CallFolder {
	return {
		bucket: BUCKET_BY_DEPLOYMENT[deployment],
		record: (record, room) => storage.playground.record(callId, record, room),
		audio: () => storage.playground.audio(callId),
		camera: (track) => storage.playground.camera(callId, track),
	};
}

/**
 * The folder of the call the metadata dispatches the agent to, by its task, in its deployment's
 * bucket:
 *   { task: "technical-interview", deployment: "main", applicationId: "0b6f…", … }
 *   → xhire, applications/0b6f…/interviews/technical/calls
 *   { task: "playground-call", deployment: "preview", callId: "5d1c…", … }
 *   → xhire-preview, playground/calls/5d1c…
 */
export function buildCallFolder(metadata: AgentMetadata): CallFolder {
	if (metadata.task === "playground-call") return buildPlaygroundFolder(metadata);
	return buildInterviewFolder(metadata);
}

/**
 * One file's uploads: whether one is in flight, and the newest version waiting for it, which
 * replaces any version that was waiting before, so that one is dropped before it starts.
 */
type Slot = { uploading: boolean; waiting: string | null };

/**
 * The archive of the call in `room`, an instance of the call's room by its sid, in the call's
 * `folder` (buildCallFolder).
 */
export function buildCallArchive({ folder, room }: { folder: CallFolder; room: string }): Archive {
	/** Each file's uploads, by key. */
	const slots = new Map<string, Slot>();

	/** The uploads of the file under `key`, none yet the first time. */
	function ensureSlot(key: string): Slot {
		const found = slots.get(key);
		if (found !== undefined) return found;
		const slot: Slot = { uploading: false, waiting: null };
		slots.set(key, slot);
		return slot;
	}

	/**
	 * Uploads the file's waiting versions, the newest each time, until none waits, logging any that
	 * fails. Ten versions handed in while one uploads → the tenth uploads next; nine never start.
	 */
	async function upload(key: string, slot: Slot): Promise<void> {
		slot.uploading = true;
		while (slot.waiting !== null) {
			const body = slot.waiting;
			slot.waiting = null;
			const stored = await safe(
				putObject({ key, body, contentType: JSON_TYPE, bucket: folder.bucket }),
			);
			if (stored.errored()) log().error({ err: stored.error(), key }, "could not archive the call");
		}
		slot.uploading = false;
	}

	/**
	 * Stores `body` in the folder as the room's `name` file: now, or next if an upload of it is in
	 * flight.
	 *   "transcript" in room RM_9kFi → applications/0b6f…/interviews/screening/calls/transcript-RM_9kFi.json
	 */
	function store(name: CallRecord, body: string): void {
		const key = folder.record(name, room);
		const slot = ensureSlot(key);
		slot.waiting = body;
		if (!slot.uploading) void upload(key, slot);
	}

	return {
		storeRequest(body) {
			store("request", body);
		},
		storeTranscript(history) {
			store("transcript", JSON.stringify(history, null, 2));
		},
		storeEditorMoves(moves) {
			store("editor", JSON.stringify(moves, null, 2));
		},
	};
}
