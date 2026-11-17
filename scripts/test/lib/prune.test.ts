import { describe, expect, it } from "vitest";

import { type Inventory, listEngineBuilds, listImagesToDelete, planPrune } from "@/lib/prune";

/**
 * The inventory of a fresh release: v3 latest and in containers/wrangler.jsonc, v2 in production,
 * v1 and v2 in the registry.
 */
const INVENTORY: Inventory = {
	latest: "v3",
	images: {
		wrangler: [
			{ name: "engine-main", tag: "v2" },
			{ name: "engine-media", tag: "v2" },
			{ name: "engine-main", tag: "v3" },
			{ name: "engine-media", tag: "v3" },
			{ name: "agents", tag: "1.1.0" },
		],
		production: [
			{ name: "engine-main", tag: "v2" },
			{ name: "engine-media", tag: "v2" },
			{ name: "agents", tag: "1.0.0" },
		],
		registry: [
			{ name: "engine-main", tags: ["v1", "v2"] },
			{ name: "engine-media", tags: ["v1", "v2"] },
			{ name: "agents", tags: ["0.9.0", "1.0.0"] },
		],
	},
	statusByVersion: {
		"engine-main:v1": "drained",
		"engine-media:v1": "inactive",
		"engine-main:v2": "current",
		"engine-media:v2": "current",
	},
};

/** INVENTORY with Temporal's statuses replaced by these. */
function withStatuses(statusByVersion: Inventory["statusByVersion"]): Inventory {
	return { ...INVENTORY, statusByVersion };
}

describe("planPrune: the engine's builds", () => {
	it("keeps the latest build, even with nothing in Temporal or the registry yet", () => {
		const [, , latest] = planPrune(INVENTORY).engine;
		expect(latest).toEqual({
			version: "v3",
			action: "keep",
			reason: "the build this checkout releases",
			images: [],
		});
	});

	it("keeps a build Temporal still runs, saying on which deployment", () => {
		const inventory = withStatuses({ ...INVENTORY.statusByVersion, "engine-main:v2": "draining" });
		const [, v2] = planPrune(inventory).engine;
		expect(v2).toMatchObject({
			action: "keep",
			reason: "Temporal still runs it: engine-main draining, engine-media current",
		});
	});

	it("keeps a build whose status Temporal did not give", () => {
		const inventory = withStatuses({ "engine-main:v2": "drained" });
		const [, v2] = planPrune(inventory).engine;
		expect(v2).toMatchObject({
			action: "keep",
			reason: "Temporal still runs it: engine-media unspecified",
		});
	});

	it("removes a drained build from the code first, while the code still has it", () => {
		const inventory = withStatuses({ "engine-main:v2": "drained", "engine-media:v2": "missing" });
		const [, v2] = planPrune(inventory).engine;
		expect(v2).toEqual({
			version: "v2",
			action: "remove-from-code",
			reason: "drained: drop its containers and classes, then release",
			images: [
				{ name: "engine-main", tag: "v2" },
				{ name: "engine-media", tag: "v2" },
			],
		});
	});

	it("keeps a drained build's images while production still runs them", () => {
		const inventory = {
			...withStatuses({ "engine-main:v2": "drained", "engine-media:v2": "drained" }),
			images: {
				...INVENTORY.images,
				wrangler: INVENTORY.images.wrangler.filter((image) => image.tag !== "v2"),
			},
		};
		const [, v2] = planPrune(inventory).engine;
		expect(v2).toMatchObject({
			action: "keep",
			reason: "drained and out of the code, but production runs it until the release",
		});
	});

	it("deletes the images of a build drained, out of the code, and no longer deployed", () => {
		const [v1] = planPrune(INVENTORY).engine;
		expect(v1).toEqual({
			version: "v1",
			action: "delete-images",
			reason: "drained, out of the code, and no longer deployed",
			images: [
				{ name: "engine-main", tag: "v1" },
				{ name: "engine-media", tag: "v1" },
			],
		});
	});
});

describe("listImagesToDelete", () => {
	it("lists every image of the plan's delete-images steps, the engine's first", () => {
		expect(listImagesToDelete(planPrune(INVENTORY))).toEqual([
			{ name: "engine-main", tag: "v1" },
			{ name: "engine-media", tag: "v1" },
			{ name: "agents", tag: "0.9.0" },
		]);
	});

	it("lists none when every step keeps or removes from the code", () => {
		const inventory = withStatuses({ ...INVENTORY.statusByVersion, "engine-main:v1": "draining" });
		const plan = planPrune({
			...inventory,
			images: { ...inventory.images, registry: [] },
		});
		expect(listImagesToDelete(plan)).toEqual([]);
	});
});

describe("listEngineBuilds", () => {
	it("lists every engine build in the code, production or the registry, once, without the agent's", () => {
		expect(listEngineBuilds(INVENTORY.images)).toEqual(["v1", "v2", "v3"]);
	});
});

describe("planPrune: the voice agent's tags", () => {
	it("keeps what production runs and what the next release ships, and deletes the rest", () => {
		expect(planPrune(INVENTORY).agents).toEqual([
			{
				version: "0.9.0",
				action: "delete-images",
				reason: "nothing runs or ships it",
				images: [{ name: "agents", tag: "0.9.0" }],
			},
			{
				version: "1.0.0",
				action: "keep",
				reason: "production runs it",
				images: [{ name: "agents", tag: "1.0.0" }],
			},
			{ version: "1.1.0", action: "keep", reason: "the next release ships it", images: [] },
		]);
	});
});
