"use client";

import { safe } from "@xhire/common";
import { type Room, RoomEvent } from "livekit-client";
import { useEffect, useEffectEvent } from "react";
import type { z } from "zod";

const decoder = new TextDecoder();

/**
 * Hands `onMessage` each message an agent publishes on `topic` in the room, read as JSON and
 * checked by `schema`: no polling. A message that does not parse is logged and dropped, so a
 * malformed one never breaks the page.
 *
 *   useData({ room, topic: INTERVIEW_TOPIC, schema: InterviewUpdateSchema, onMessage: (update) => … })
 *
 * `onMessage` may change on every render; the room is subscribed to once per room and topic.
 */
export function useData<S extends z.ZodType>({
	room,
	topic,
	schema,
	onMessage,
}: {
	room: Room;
	topic: string;
	schema: S;
	onMessage: (message: z.infer<S>) => void;
}): void {
	const deliver = useEffectEvent(onMessage);
	useEffect(() => {
		function onData(payload: Uint8Array, _from?: unknown, _kind?: unknown, received?: string) {
			if (received !== topic) return;
			/** Not JSON, or JSON the schema refuses: either way logged and dropped. */
			const json = safe(() => JSON.parse(decoder.decode(payload)));
			const read = schema.safeParse(json.errored() ? null : json.unwrap());
			if (json.errored() || !read.success) {
				console.error(`could not read a message on ${topic}`, json.error() ?? read.error);
				return;
			}
			deliver(read.data);
		}
		room.on(RoomEvent.DataReceived, onData);
		return () => {
			room.off(RoomEvent.DataReceived, onData);
		};
	}, [room, topic, schema]);
}
