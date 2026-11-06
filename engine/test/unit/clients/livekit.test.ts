import { InterviewIdSchema } from "@xhire/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { countActiveRecordings } from "@/clients/livekit";

/** What LiveKit answers: the recordings it lists. */
const listEgress = vi.hoisted(() => vi.fn());

vi.mock("livekit-server-sdk", async (original) => ({
	...(await original<typeof import("livekit-server-sdk")>()),
	// The Egress API, with the one read the tests answer: a function, as the SDK's is called with new.
	EgressClient: function EgressClient() {
		return { listEgress };
	},
}));

/** The interview, whose id is also its call's room. */
const INTERVIEW = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

beforeEach(() => {
	vi.stubEnv("LIVEKIT_URL", "ws://localhost:7880");
	vi.stubEnv("LIVEKIT_API_KEY", "devkey");
	vi.stubEnv("LIVEKIT_API_SECRET", "secret");
	listEgress.mockReset();
});

describe("countActiveRecordings", () => {
	it("asks for the room's recordings that have not ended, and counts them", async () => {
		listEgress.mockResolvedValue([{ egressId: "EG_1" }, { egressId: "EG_2" }]);

		expect(await countActiveRecordings(INTERVIEW)).toBe(2);
		expect(listEgress).toHaveBeenCalledWith({ roomName: INTERVIEW, active: true });
	});

	it("counts none once they have all ended", async () => {
		listEgress.mockResolvedValue([]);

		expect(await countActiveRecordings(INTERVIEW)).toBe(0);
	});
});
