import { describe, expect, it } from "vitest";

import { REFERENCE_ENCODING, REFERENCE_KEYS } from "@/payloads";

describe("the offloaded payload reference", () => {
	it("keeps the format runs' histories already hold: a new one is a new versioned encoding", () => {
		expect(REFERENCE_ENCODING).toBe("binary/r2-offload-v1");
		expect(REFERENCE_KEYS).toEqual({ encoding: "encoding", bucket: "r2-bucket", key: "r2-key" });
	});
});
