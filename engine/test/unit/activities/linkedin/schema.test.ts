import { m } from "@test/linkedin";
import { describe, expect, it } from "vitest";

import {
	CommentSchema,
	NamedSchema,
	PostSchema,
	ProfileSchema,
} from "@/activities/linkedin/schema";

/**
 * HarvestAPI items as the actors return them, made up but in their shape, with some of the
 * many fields we never read.
 */
const item = {
	id: "ACoAAB",
	publicIdentifier: "galal-ahmed",
	linkedinUrl: "https://www.linkedin.com/in/galal-ahmed",
	headline: "Backend Engineer",
	about: "I build payment systems.",
	photo: "https://media.licdn.com/photo.jpg",
	registeredAt: "2018-01-01T10:00:00.000Z",
	connectionsCount: 500,
	experience: [
		{
			position: "Senior Backend Engineer",
			companyName: "Paymob",
			employmentType: "Full-time",
			description: "Led payments.",
			startDate: { month: "Jan", year: 2022, text: "Jan 2022" },
			endDate: { text: "Present" },
			companyLogo: { url: "https://media.licdn.com/logo.png" },
		},
		{
			position: "Intern",
			companyName: "Fawry",
			employmentType: "Internship",
			startDate: { year: 2018, text: "2018" },
			endDate: { year: 2018, text: "2018" },
		},
		{
			position: "Engineer",
			companyName: "Valeo",
			employmentType: "دوام كامل",
			startDate: { month: "Mar", year: 2019 },
			endDate: { month: "Dec", year: 2021 },
		},
	],
	education: [
		{
			schoolName: "Cairo University",
			degree: "BSc",
			startDate: { month: "Sep", year: 2014 },
			endDate: { month: "Jun", year: 2018 },
		},
	],
	skills: [{ name: "Go" }, { name: "PostgreSQL" }],
	receivedRecommendations: [
		{ givenBy: "Hesham Adel", givenByHeadline: "Engineering Manager", description: "Galal led…" },
		{ givenBy: "Empty", description: "" },
	],
};

describe("ProfileSchema", () => {
	it("reads what we use of a profile, and drops the rest", () => {
		expect(ProfileSchema.parse(item)).toEqual({
			username: "galal-ahmed",
			headline: "Backend Engineer",
			about: "I build payment systems.",
			photo: "https://media.licdn.com/photo.jpg",
			registeredAt: Date.parse("2018-01-01T10:00:00.000Z"),
			positions: [
				{
					title: "Senior Backend Engineer",
					company: "Paymob",
					type: "full-time",
					description: "Led payments.",
					start: m("2022-01"),
					end: null,
				},
				// A year alone runs from its January to its December.
				{
					title: "Intern",
					company: "Fawry",
					type: "internship",
					description: null,
					start: m("2018-01"),
					end: m("2018-12"),
				},
				// A label we do not know, here a localised one, is an unknown type.
				{
					title: "Engineer",
					company: "Valeo",
					type: null,
					description: null,
					start: m("2019-03"),
					end: m("2021-12"),
				},
			],
			schools: [
				{ name: "Cairo University", degree: "BSc", start: m("2014-09"), end: m("2018-06") },
			],
			skills: ["Go", "PostgreSQL"],
			// One with no text says nothing, so it is not read.
			recommendations: [
				{ writer: "Hesham Adel", headline: "Engineering Manager", text: "Galal led…" },
			],
		});
	});

	it("reads a sparse profile as empty, never as placeholder text", () => {
		const sparse = ProfileSchema.parse({
			publicIdentifier: "sparse",
			headline: "",
			experience: [{ startDate: null, endDate: null }],
		});

		expect(sparse).toMatchObject({
			headline: null,
			about: null,
			photo: null,
			registeredAt: null,
			positions: [
				{ title: null, company: null, type: null, description: null, start: null, end: null },
			],
			schools: [],
			skills: [],
			recommendations: [],
		});
	});

	it("tells a profile from HarvestAPI's answer for one it could not read", () => {
		expect(NamedSchema.safeParse(item).success).toBe(true);
		expect(NamedSchema.safeParse({ error: "Profile not found" }).success).toBe(false);
	});
});

describe("PostSchema and CommentSchema", () => {
	it("read a post's text and when it was posted", () => {
		const post = {
			id: "1",
			content: "How we shard Postgres",
			postedAt: { timestamp: 1_790_000_000_000, date: "…" },
		};

		expect(PostSchema.parse(post)).toEqual({
			text: "How we shard Postgres",
			postedAt: 1_790_000_000_000,
		});
		expect(PostSchema.parse({ postedAt: { timestamp: 1 } })).toEqual({ text: "", postedAt: 1 });
	});

	it("read a comment with the post it answers", () => {
		const comment = {
			commentary: "Agreed.",
			createdAt: "2026-09-09T05:17:11.004Z",
			post: { content: "Payments at scale" },
		};

		expect(CommentSchema.parse(comment)).toEqual({
			text: "Agreed.",
			postedAt: Date.parse("2026-09-09T05:17:11.004Z"),
			post: "Payments at scale",
		});
		expect(CommentSchema.parse({ createdAt: "2026-09-09T05:17:11.004Z" })).toMatchObject({
			text: "",
			post: null,
		});
	});
});
