import { application } from "@test/seed";
import type { ApplicationId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Linkedin } from "@/models/linkedin";
import type { LinkedinScrape } from "@/schemas/linkedin";

const linkedin = new Linkedin();

/** A raw recommendation, as the profile actor returns one, with a field we do not read. */
const RAW_RECOMMENDATION = {
	givenBy: "Hesham Adel",
	givenByHeadline: "Engineering Manager at Paymob",
	description: "I managed Galal for two years.",
	givenAt: { month: "Mar", year: 2024 },
};

/** Galal's LinkedIn as screening read it: one of each list, two posts, and a comment. */
function scrape(applicationId: ApplicationId): LinkedinScrape {
	return {
		applicationId,
		fetchedAt: 1_792_519_277_735,
		profile: {
			username: "galal-ahmed",
			headline: "Backend Engineer at Paymob",
			about: null,
			photo: "https://media.licdn.com/galal.jpg",
			registeredAt: 1_420_070_400_000,
			raw: {
				publicIdentifier: "galal-ahmed",
				followerCount: 812,
				receivedRecommendations: [RAW_RECOMMENDATION],
			},
		},
		positions: [
			{
				title: "Backend Engineer",
				company: "Paymob",
				employmentType: "full-time",
				description: "Payouts.",
				startMonth: "2021-04",
				endMonth: null,
				raw: { position: "Backend Engineer", companyName: "Paymob", location: "Cairo" },
			},
		],
		schools: [
			{
				name: "Cairo University",
				degree: "BSc",
				startMonth: "2014-01",
				endMonth: "2018-12",
				raw: { schoolName: "Cairo University" },
			},
		],
		skills: [{ name: "Go", raw: { name: "Go", endorsements: 12 } }],
		recommendations: [
			{
				writer: "Hesham Adel",
				headline: "Engineering Manager at Paymob",
				text: "I managed Galal for two years.",
				raw: RAW_RECOMMENDATION,
			},
		],
		posts: [
			{
				text: "We shipped payouts v2.",
				postedAt: 1_790_000_000_000,
				raw: { content: "We shipped" },
			},
			{ text: "", postedAt: 1_780_000_000_000, raw: { content: null, images: ["a.png"] } },
		],
		comments: [
			{
				text: "Agreed",
				postedAt: 1_785_000_000_000,
				post: "Is Go worth it?",
				raw: { commentary: "Agreed" },
			},
		],
	};
}

describe("Linkedin", () => {
	it("keeps what was read of the LinkedIn, and reads it back whole, raw objects and all", async () => {
		const { applicationId } = await application();

		await linkedin.keep(scrape(applicationId));

		expect(await linkedin.ofApplication(applicationId)).toEqual(scrape(applicationId));
	});

	it("keeps each list in the actor's order, one row per item, past D1's 100 values", async () => {
		const { applicationId } = await application();
		const skills = Array.from({ length: 40 }, (_, index) => ({
			name: `Skill ${index}`,
			raw: { name: `Skill ${index}` },
		}));

		await linkedin.keep({ ...scrape(applicationId), skills });

		const kept = await linkedin.ofApplication(applicationId);
		expect(kept?.skills.map(({ name }) => name)).toEqual(skills.map(({ name }) => name));
	});

	it("replaces what was kept before, when screening reads the LinkedIn again", async () => {
		const { applicationId } = await application();
		await linkedin.keep(scrape(applicationId));
		const again = { ...scrape(applicationId), fetchedAt: 1_800_000_000_000, posts: [], skills: [] };

		await linkedin.keep(again);
		await linkedin.keep(again);

		expect(await linkedin.ofApplication(applicationId)).toEqual(again);
	});

	it("gives null before the LinkedIn was read, and refuses an id no uuid", async () => {
		const { applicationId } = await application();

		expect(await linkedin.ofApplication(applicationId)).toBeNull();
		await expect(linkedin.ofApplication(JSON.parse('"nope"'))).rejects.toThrow();
	});

	it("goes with its application", async () => {
		const { applicationId } = await application();
		await linkedin.keep(scrape(applicationId));

		await db.deleteFrom("applications").where("id", "=", applicationId).execute();

		expect(await linkedin.ofApplication(applicationId)).toBeNull();
		const left = await db
			.selectFrom("linkedinRecommendations")
			.select("position")
			.where("applicationId", "=", applicationId)
			.execute();
		expect(left).toEqual([]);
	});

	it("refuses a month not in 2024-04's form, keeping nothing", async () => {
		const { applicationId } = await application();
		const [position] = scrape(applicationId).positions;
		if (position === undefined) throw new Error("the scrape should have a position");

		await expect(
			linkedin.keep({
				...scrape(applicationId),
				positions: [{ ...position, startMonth: "Apr 2024" }],
			}),
		).rejects.toThrow();
		expect(await linkedin.ofApplication(applicationId)).toBeNull();
	});
});
