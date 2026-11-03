import { newPostId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import {
	altOf,
	IMAGE_TYPES,
	imageKey,
	imageProblem,
	type LibraryImage,
	MAX_IMAGE_BYTES,
	searchImages,
} from "@/blog/images";

describe("searchImages", () => {
	const team: LibraryImage = { key: "blog/a/1.png", name: "team photo.png", uploadedAt: 2 };
	const menu: LibraryImage = { key: "blog/a/2.jpg", name: "Café menu.jpg", uploadedAt: 1 };

	it("finds the images whose name holds the search, whatever its case or accents", () => {
		expect(searchImages([team, menu], "CAFE")).toEqual([menu]);
		expect(searchImages([team, menu], "photo")).toEqual([team]);
		expect(searchImages([team, menu], "logo")).toEqual([]);
	});

	it("lists every image for an empty search", () => {
		expect(searchImages([team, menu], "  ")).toEqual([team, menu]);
	});
});

describe("altOf", () => {
	it("names the image by its file, without its extension or brackets", () => {
		expect(altOf("team photo.png")).toBe("team photo");
		expect(altOf("[draft] v2.final.jpg")).toBe("draft v2.final");
	});
});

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
	const postId = newPostId();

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
