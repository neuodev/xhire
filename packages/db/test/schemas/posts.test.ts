import { describe, expect, it } from "vitest";

import {
	hasChanges,
	isPublishable,
	PostAssetSchema,
	PostSlugSchema,
	postStatus,
} from "@/schemas/posts";

describe("PostSlugSchema", () => {
	it("takes lower-case words joined by single hyphens", () => {
		for (const slug of ["hiring-in-egypt", "2026-salaries", "hiring"])
			expect(PostSlugSchema.safeParse(slug).success).toBe(true);
		for (const slug of ["Hiring", "hiring_in_egypt", "-hiring", "hiring-", "hiring--egypt", ""])
			expect(PostSlugSchema.safeParse(slug).success).toBe(false);
	});
});

describe("PostAssetSchema", () => {
	it("takes a key in a post's folder under blog/", () => {
		const key = `blog/${crypto.randomUUID()}/${crypto.randomUUID()}.png`;

		expect(PostAssetSchema.safeParse(key).success).toBe(true);
		for (const other of [`/${key}`, "logo/white/ar.png", "blog/cover.png", "blog/a/b"])
			expect(PostAssetSchema.safeParse(other).success).toBe(false);
	});
});

describe("isPublishable", () => {
	const draft = { title: "Hiring in Egypt", image: "blog/a/b.png", body: "We hire." };

	it("needs a title and a body beyond spaces, and a preview image", () => {
		expect(isPublishable(draft)).toBe(true);
		expect(isPublishable({ ...draft, title: " " })).toBe(false);
		expect(isPublishable({ ...draft, body: "\n" })).toBe(false);
		expect(isPublishable({ ...draft, image: null })).toBe(false);
	});
});

describe("postStatus", () => {
	it("tells a draft, a scheduled post and a public one apart", () => {
		const now = Date.now();

		expect(postStatus({ publishAt: null }, now)).toBe("draft");
		expect(postStatus({ publishAt: now + 1 }, now)).toBe("scheduled");
		expect(postStatus({ publishAt: now }, now)).toBe("published");
	});
});

describe("hasChanges", () => {
	it("is whether a published post's drafts were saved after its live revision", () => {
		expect(hasChanges({ revisedAt: 1000, draftedAt: 2000 })).toBe(true);
		expect(hasChanges({ revisedAt: 1000, draftedAt: 1000 })).toBe(false);
		expect(hasChanges({ revisedAt: null, draftedAt: 2000 })).toBe(false);
	});
});
