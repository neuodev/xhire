import { describe, expect, it } from "vitest";

import { buildReference, parseImageReference, planImages, REGISTRY } from "@/lib/images";

/** The account every reference below is under. */
const ACCOUNT = "71ff617ac9880739917258ea4cde751b";

/** The images every plan below runs and builds, unless the test is about them. */
const ENGINE_MAIN = { name: "engine-main", tag: "v1" };
const ENGINE_MEDIA = { name: "engine-media", tag: "v1" };
const AGENTS = { name: "agents", tag: "1.0.0" };

describe("parseImageReference", () => {
	it("parses one of our images into its name and tag", () => {
		expect(parseImageReference(`${REGISTRY}/${ACCOUNT}/engine-main:v1`, ACCOUNT)).toEqual(
			ENGINE_MAIN,
		);
	});

	it("leaves out a public image", () => {
		expect(parseImageReference("docker.io/livekit/egress:v1.15.0", ACCOUNT)).toBeNull();
	});

	it("leaves out an image of another account", () => {
		expect(parseImageReference(`${REGISTRY}/another/engine-main:v1`, ACCOUNT)).toBeNull();
	});

	it("leaves out an image with no tag", () => {
		expect(parseImageReference(`${REGISTRY}/${ACCOUNT}/agents`, ACCOUNT)).toBeNull();
	});
});

describe("buildReference", () => {
	it("gives the image's full reference in our registry", () => {
		expect(buildReference(AGENTS, ACCOUNT)).toBe(`${REGISTRY}/${ACCOUNT}/agents:1.0.0`);
	});

	it("is what parseImageReference reads back", () => {
		expect(parseImageReference(buildReference(ENGINE_MEDIA, ACCOUNT), ACCOUNT)).toEqual(
			ENGINE_MEDIA,
		);
	});
});

describe("planImages", () => {
	it("pushes nothing when the registry holds every image the containers run", () => {
		const plan = planImages({
			running: [ENGINE_MAIN, ENGINE_MEDIA, AGENTS],
			registry: [
				{ name: "engine-main", tags: ["v1"] },
				{ name: "engine-media", tags: ["v1"] },
				{ name: "agents", tags: ["0.9.0", "1.0.0"] },
			],
			built: [ENGINE_MAIN, ENGINE_MEDIA, AGENTS],
		});

		expect(plan).toEqual({ push: [], problems: [] });
	});

	it("pushes every image to an empty registry, as on the first release", () => {
		const plan = planImages({
			running: [ENGINE_MAIN, ENGINE_MEDIA, AGENTS],
			registry: [],
			built: [ENGINE_MAIN, ENGINE_MEDIA, AGENTS],
		});

		expect(plan).toEqual({ push: [ENGINE_MAIN, ENGINE_MEDIA, AGENTS], problems: [] });
	});

	it("pushes only the missing image, never one already in the registry", () => {
		const plan = planImages({
			running: [ENGINE_MAIN, ENGINE_MEDIA],
			registry: [{ name: "engine-main", tags: ["v1"] }],
			built: [ENGINE_MAIN, ENGINE_MEDIA],
		});

		expect(plan).toEqual({ push: [ENGINE_MEDIA], problems: [] });
	});

	it("keeps running an older tag in the registry beside the one this checkout builds", () => {
		const plan = planImages({
			running: [
				{ name: "engine-main", tag: "v1" },
				{ name: "engine-main", tag: "v2" },
			],
			registry: [{ name: "engine-main", tags: ["v1"] }],
			built: [{ name: "engine-main", tag: "v2" }],
		});

		expect(plan).toEqual({ push: [{ name: "engine-main", tag: "v2" }], problems: [] });
	});

	it("stops on a missing image this checkout builds another tag of", () => {
		const plan = planImages({
			running: [AGENTS],
			registry: [],
			built: [{ name: "agents", tag: "1.0.1" }],
		});

		expect(plan.push).toEqual([]);
		expect(plan.problems).toEqual([
			"agents:1.0.0 is not in the registry, and this checkout builds agents:1.0.1",
			"this checkout builds agents:1.0.1, which no container in containers/wrangler.jsonc runs: add it there, or it never ships",
		]);
	});

	it("stops on a missing image this checkout builds nothing of", () => {
		const plan = planImages({ running: [{ name: "ghost", tag: "v1" }], registry: [], built: [] });

		expect(plan.problems).toEqual([
			"ghost:v1 is not in the registry, and this checkout builds no ghost image",
		]);
	});

	it("stops on a build no container runs, though the registry has it", () => {
		const plan = planImages({
			running: [ENGINE_MAIN],
			registry: [{ name: "engine-main", tags: ["v1", "v2"] }],
			built: [{ name: "engine-main", tag: "v2" }],
		});

		expect(plan.problems).toEqual([
			"this checkout builds engine-main:v2, which no container in containers/wrangler.jsonc runs: add it there, or it never ships",
		]);
	});
});
