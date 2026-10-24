import { describe, expect, it } from "vitest";

import { IMAGE_TYPES, imageKey, imageProblem, MAX_IMAGE_BYTES } from "@/blog/images";

describe("imageProblem", () => {
	it("takes every image type a post takes, up to MAX_IMAGE_BYTES", () => {
		for (const type of Object.keys(IMAGE_TYPES))
			expect(imageProblem({ type, size: MAX_IMAGE_BYTES })).toBeNull();
	});

	it("refuses any other type, and a larger image", () => {
		expect(imageProblem({ type: "application/pdf", size: 1000 })).toBe("image-type");
		expect(imageProblem({ type: "image/heic", size: 1000 })).toBe("image-type");
		expect(imageProblem({ type: "image/png", size: MAX_IMAGE_BYTES + 1 })).toBe("image-size");
	});
});

describe("imageKey", () => {
	const postId = crypto.randomUUID();

	it("puts each image in the post's folder, under a name of its own", () => {
		const key = imageKey({ postId, type: "image/svg+xml" });

		expect(key).toMatch(new RegExp(`^blog/${postId}/[0-9a-f-]{36}\\.svg$`));
		expect(imageKey({ postId, type: "image/svg+xml" })).not.toBe(key);
		expect(imageKey({ postId, type: "image/jpeg" })).toMatch(/\.jpg$/);
	});

	it("throws for a type a post does not take", () => {
		expect(() => imageKey({ postId, type: "application/pdf" })).toThrow();
	});
});
