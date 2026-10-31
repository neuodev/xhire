/**
 * Each call's record in the bucket, for debugging, in every environment: the last request the
 * agent sent Claude, as it was sent, and the transcript, with the tool calls between its lines.
 * One folder per call, under its application, beside everything else the application keeps:
 *
 *   applications/<application id>/interviews/<kind>/<room>/request.json      the last request
 *   applications/<application id>/interviews/<kind>/<room>/transcript.json   the call so far
 *
 * <kind> is the interview's, `screening` or `technical`; <room> is the call's LiveKit room, so a
 * call joined again, in a new room, keeps its own folder. Every request carries the whole
 * conversation before it, so the last one holds what the ones before did, and each replaces the
 * one before; what is lost is only what a single request adds (the clock, a reply dropped as the
 * candidate went on). A request is stored as it is sent, so one that fails is kept as well as one
 * that answers; its upload does not hold the request up, as the agent's reply would wait on it.
 * The transcript is written again as each line is added, so it is there while the call goes on.
 * A file uploads one version at a time, and a version not yet started gives way to a newer one,
 * so the newest is the one stored and no stale one is sent. A file that fails to store is logged
 * and the call goes on: the interview matters more than its record.
 */
import { log } from "@livekit/agents";
import { type CallTask, safeAsync } from "@xhire/common";

import { putObject } from "@/bucket";

/** The kind of interview each call task holds, as its folder names it. */
const KINDS = {
	"screening-interview": "screening",
	"technical-interview": "technical",
} as const satisfies Record<CallTask, string>;

/** A JSON file's content type. */
const JSON_TYPE = "application/json";

/** What a call archives: its last request to Claude, and the transcript so far. */
export type Archive = {
	/** Stores the request, `body` as it is sent, over the one before. */
	request(body: string): void;
	/** Stores the transcript, over the one before. */
	transcript(history: object): void;
};

/**
 * The folder of one call's record:
 *   callFolder({ applicationId: "0b6f…", task: "screening-interview", room: "screening-interview-9c1e…" })
 *   → applications/0b6f…/interviews/screening/screening-interview-9c1e…
 */
export function callFolder({
	applicationId,
	task,
	room,
}: {
	applicationId: string;
	task: CallTask;
	room: string | undefined;
}): string {
	if (room === undefined) throw new Error("A room has no name until the agent connects to it");
	return `applications/${applicationId}/interviews/${KINDS[task]}/${room}`;
}

/**
 * One file's uploads: whether one is in flight, and the newest version waiting for it, which
 * replaces any version that was waiting before, so that one is dropped before it starts.
 */
type Slot = { uploading: boolean; waiting: string | null };

/** The archive of the call whose folder is `folder` (callFolder). */
export function callArchive(folder: string): Archive {
	/** Each file's uploads, by key. */
	const slots = new Map<string, Slot>();

	/** The uploads of the file under `key`, none yet the first time. */
	function slotOf(key: string): Slot {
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
			const stored = await safeAsync(() => putObject({ key, body, contentType: JSON_TYPE }));
			if (stored.errored()) log().error({ err: stored.error(), key }, "could not archive the call");
		}
		slot.uploading = false;
	}

	/** Stores `body` under the folder as `name`: now, or next if an upload of it is in flight. */
	function store(name: string, body: string): void {
		const key = `${folder}/${name}`;
		const slot = slotOf(key);
		slot.waiting = body;
		if (!slot.uploading) void upload(key, slot);
	}

	return {
		request(body) {
			store("request.json", body);
		},
		transcript(history) {
			store("transcript.json", JSON.stringify(history, null, 2));
		},
	};
}
