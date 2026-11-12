/**
 * LiveKit's room API, faked through `fetch`, which livekit-server-sdk's RoomServiceClient reaches
 * it with (Twirp over HTTP): a third-party API, which no test calls for real. The pool's sweep
 * (src/voice/pool.ts) asks it which of its rooms are still live (ListRooms).
 */
import { vi } from "vitest";
import { z } from "zod";

/** A ListRooms request's body, as the SDK sends it: { "names": ["7c1e…", "9a2b…"] }. */
const ListRoomsSchema = z.looseObject({ names: z.array(z.string()) });

/** One request LiveKit's fake was sent: where, and the rooms it asked about. */
export type ListRooms = { url: string; names: string[] };

/**
 * LiveKit with `liveRooms` open: ListRooms answers with those of the rooms asked about it has, as
 * the real one does, and each request is recorded in the array returned:
 *   fakeLiveKit(["7c1e…"]), asked about ["7c1e…", "9a2b…"] → { "rooms": [{ "name": "7c1e…" }] }
 */
export function fakeLiveKit(liveRooms: string[]): ListRooms[] {
	const requests: ListRooms[] = [];
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		const asked = ListRoomsSchema.parse(JSON.parse(String(init?.body))).names;
		requests.push({ url: String(input), names: asked });
		const open = asked.filter((name) => liveRooms.includes(name));
		return Response.json({ rooms: open.map((name) => ({ name })) });
	});
	return requests;
}

/** LiveKit refusing the pool's key: every request is 401, which the SDK throws on at once. */
export function refuseLiveKit(): void {
	vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
		Response.json({ code: "unauthenticated", msg: "invalid token" }, { status: 401 }),
	);
}
