import { ApplicationIdSchema } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { scrapeRows } from "@/activities/linkedin/rows";

/** Whose, and when. */
const APPLICATION_ID = ApplicationIdSchema.parse("0b6f9c55-2f4e-4d43-9a76-1f3b7f2a1c10");
const FETCHED_AT = 1_792_519_277_735;

/** A position as the profile actor gives it, with a field we do not read. */
const POSITION = {
	position: "Backend Engineer",
	companyName: "Paymob",
	employmentType: "Full-time",
	description: "Payouts.",
	startDate: { month: "Apr", year: 2021, text: "Apr 2021" },
	endDate: { text: "Present" },
	location: "Cairo",
};

/** A school, its start a year without a month. */
const SCHOOL = {
	schoolName: "Cairo University",
	degree: "BSc",
	startDate: { year: 2014 },
	endDate: { month: "Jun", year: 2018 },
};

/** A recommendation, and one with no text, which screening leaves out but is kept. */
const RECOMMENDATION = {
	givenBy: "Hesham Adel",
	givenByHeadline: "Engineering Manager at Paymob",
	description: "I managed Galal for two years.",
	givenAt: "March 2024",
};
const EMPTY_RECOMMENDATION = { givenBy: "Omar", givenByHeadline: null };

/** Galal's profile item, whole. */
const PROFILE = {
	publicIdentifier: "galal-ahmed",
	headline: "Backend Engineer at Paymob",
	about: "",
	photo: "https://media.licdn.com/galal.jpg",
	registeredAt: "2015-01-01T00:00:00.000Z",
	followerCount: 812,
	experience: [POSITION],
	education: [SCHOOL],
	skills: [{ name: "Go", endorsements: 12 }, { name: " " }],
	receivedRecommendations: [RECOMMENDATION, EMPTY_RECOMMENDATION],
};

/** A post, and one with no text, kept all the same. */
const POST = { content: "We shipped payouts v2.", postedAt: { timestamp: 1_790_000_000_000 } };
const BLANK_POST = { content: null, postedAt: { timestamp: 1_780_000_000_000 }, images: ["a.png"] };

const COMMENT = {
	commentary: "Agreed.",
	createdAt: "2026-09-09T05:17:11.004Z",
	post: { content: "Payments at scale" },
};

describe("scrapeRows", () => {
	it("gives each part the columns screening reads, and its object whole", () => {
		const rows = scrapeRows({
			applicationId: APPLICATION_ID,
			fetchedAt: FETCHED_AT,
			profile: PROFILE,
			posts: [POST, BLANK_POST],
			comments: [COMMENT],
		});

		expect(rows).toEqual({
			applicationId: APPLICATION_ID,
			fetchedAt: FETCHED_AT,
			profile: {
				username: "galal-ahmed",
				headline: "Backend Engineer at Paymob",
				// An empty about says nothing, as screening reads it.
				about: null,
				photo: "https://media.licdn.com/galal.jpg",
				registeredAt: Date.parse("2015-01-01T00:00:00.000Z"),
				raw: PROFILE,
			},
			positions: [
				{
					title: "Backend Engineer",
					company: "Paymob",
					employmentType: "full-time",
					description: "Payouts.",
					startMonth: "2021-04",
					endMonth: null,
					raw: POSITION,
				},
			],
			// A year without a month starts in January.
			schools: [
				{
					name: "Cairo University",
					degree: "BSc",
					startMonth: "2014-01",
					endMonth: "2018-06",
					raw: SCHOOL,
				},
			],
			// A skill with an empty name says nothing, so it is left out.
			skills: [{ name: "Go", raw: { name: "Go", endorsements: 12 } }],
			recommendations: [
				{
					writer: "Hesham Adel",
					headline: "Engineering Manager at Paymob",
					text: "I managed Galal for two years.",
					raw: RECOMMENDATION,
				},
				{ writer: "Omar", headline: null, text: null, raw: EMPTY_RECOMMENDATION },
			],
			posts: [
				{ text: "We shipped payouts v2.", postedAt: 1_790_000_000_000, raw: POST },
				{ text: "", postedAt: 1_780_000_000_000, raw: BLANK_POST },
			],
			comments: [
				{
					text: "Agreed.",
					postedAt: Date.parse("2026-09-09T05:17:11.004Z"),
					post: "Payments at scale",
					raw: COMMENT,
				},
			],
		});
	});

	it("gives empty lists for a profile with none, and for no posts or comments", () => {
		const rows = scrapeRows({
			applicationId: APPLICATION_ID,
			fetchedAt: FETCHED_AT,
			profile: { publicIdentifier: "galal-ahmed" },
			posts: [],
			comments: [],
		});

		expect(rows).toMatchObject({
			positions: [],
			schools: [],
			skills: [],
			recommendations: [],
			posts: [],
			comments: [],
		});
	});
});
