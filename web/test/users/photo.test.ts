import { describe, expect, it } from "vitest";

import { findPhotoProblem, PHOTO_ACCEPT, photoExtension, photoUrl } from "@/users/photo";

/** A file of `type`, `bytes` long, as the picker gives one. */
function picked(type: string, bytes: number): File {
	return new File([new Uint8Array(bytes)], "me", { type });
}

/** 10 MB, a photo's largest: 10 × 1024 × 1024 bytes. */
const TEN_MB = 10 * 1024 * 1024;

describe("findPhotoProblem", () => {
	it("takes a JPG or PNG of up to 10 MB", () => {
		expect(findPhotoProblem(picked("image/jpeg", TEN_MB))).toBeNull();
		expect(findPhotoProblem(picked("image/png", 1))).toBeNull();
	});

	it("refuses WebP and anything else that is no JPG or PNG, whatever its size", () => {
		expect(findPhotoProblem(picked("image/webp", 1))).toBe("type");
		expect(findPhotoProblem(picked("application/pdf", 1))).toBe("type");
	});

	it("refuses a photo over 10 MB", () => {
		expect(findPhotoProblem(picked("image/png", TEN_MB + 1))).toBe("size");
	});
});

describe("photoExtension", () => {
	it("names the extension a photo is kept under, and none for another type", () => {
		expect(photoExtension("image/jpeg")).toBe("jpg");
		expect(photoExtension("image/png")).toBe("png");
		expect(photoExtension("image/webp")).toBeNull();
	});
});

describe("PHOTO_ACCEPT", () => {
	it("offers the picker JPG and PNG only", () => {
		expect(PHOTO_ACCEPT).toBe("image/jpeg,image/png");
	});
});

describe("photoUrl", () => {
	it("reads a photo at its key, on our own origin", () => {
		expect(photoUrl("photos/3f9a/8c2e.jpg")).toBe("/photos/3f9a/8c2e.jpg");
	});
});
