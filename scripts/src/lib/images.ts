/**
 * Which of our container images a release builds and pushes. An image's tag is never pushed twice:
 * Temporal pins workflows to an engine build, and expects its image never to change, so a tag
 * already in Cloudflare's registry stays as it is, and only one missing there is built, from this
 * checkout, when this checkout builds that very tag.
 *
 *   containers/wrangler.jsonc runs engine-main:v1, engine-media:v1, agents:1.0.0
 *   the registry has           engine-main:v1
 *   this checkout builds       engine-main:v1, engine-media:v1, agents:1.0.1
 *   → push engine-media:v1; agents:1.0.0 is a problem (missing, and this checkout builds 1.0.1),
 *     and so is agents:1.0.1 (built here, but no container runs it)
 */

import { z } from "zod";

/** Cloudflare's registry, where our images are, under our account. */
export const REGISTRY = "registry.cloudflare.com";

/** One of our images, by its repository's name and its tag: engine-main:v1 → { name: "engine-main", tag: "v1" }. */
export type Image = { name: string; tag: string };

/**
 * A repository in the registry and its tags, as `wrangler containers images list --json` prints
 * them: { "name": "engine-main", "tags": ["v1"] }.
 */
export const RepositorySchema = z.strictObject({ name: z.string(), tags: z.array(z.string()) });

/** A repository in the registry and its tags. */
export type Repository = z.infer<typeof RepositorySchema>;

/** What a release does with our images: those it pushes, and why it cannot go on, if it cannot. */
export type ImagePlan = { push: Image[]; problems: string[] };

/**
 * The image a container runs, when it is one of ours, in our account's registry; null for any
 * other (a public image, as Egress's is):
 *   registry.cloudflare.com/71ff…/engine-main:v1, account 71ff… → { name: "engine-main", tag: "v1" }
 *   docker.io/livekit/egress:v1.15.0                           → null
 *   registry.cloudflare.com/71ff…/agents (no tag)              → null
 */
export function parseImageReference(reference: string, account: string): Image | null {
	const prefix = `${REGISTRY}/${account}/`;
	if (!reference.startsWith(prefix)) return null;
	const [name, tag] = reference.slice(prefix.length).split(":");
	if (name === undefined || tag === undefined) return null;
	return { name, tag };
}

/** An image's full reference in our registry: engine-main:v1 → registry.cloudflare.com/71ff…/engine-main:v1. */
export function buildReference(image: Image, account: string): string {
	return `${REGISTRY}/${account}/${image.name}:${image.tag}`;
}

/**
 * What to push, and what stops the release: an image a container runs that is neither in the
 * registry nor built by this checkout cannot be had, and an image this checkout builds that no
 * container runs would never ship (examples above).
 */
export function planImages({
	running,
	registry,
	built,
}: {
	/** Our images containers/wrangler.jsonc runs. */
	running: readonly Image[];
	/** What the registry holds. */
	registry: readonly Repository[];
	/** The images this checkout builds, each at the tag it gives it. */
	built: readonly Image[];
}): ImagePlan {
	const missing = running.filter((image) => !isInRegistry(image, registry));
	const push = missing.filter((image) => isListed(image, built));
	const lost = missing
		.filter((image) => !isListed(image, built))
		.map((image) => describeMissingImage(image, built));
	const unshipped = built
		.filter((image) => !isListed(image, running))
		.map(
			(image) =>
				`this checkout builds ${image.name}:${image.tag}, which no container in containers/wrangler.jsonc runs: add it there, or it never ships`,
		);
	return { push, problems: [...lost, ...unshipped] };
}

/** Whether the registry holds the image's tag. */
function isInRegistry(image: Image, registry: readonly Repository[]): boolean {
	return registry.some(
		(repository) => repository.name === image.name && repository.tags.includes(image.tag),
	);
}

/** Whether the list has the image, at its tag. */
function isListed(image: Image, images: readonly Image[]): boolean {
	return images.some((each) => each.name === image.name && each.tag === image.tag);
}

/**
 * Why an image a container runs cannot be had: it is not in the registry, and this checkout
 * builds another tag of it, or nothing of that name.
 *   agents:1.0.0, built agents:1.0.1 → "agents:1.0.0 is not in the registry, and this checkout builds agents:1.0.1"
 *   ghost:v1, nothing built          → "ghost:v1 is not in the registry, and this checkout builds no ghost image"
 */
function describeMissingImage(image: Image, built: readonly Image[]): string {
	const lacking = `${image.name}:${image.tag} is not in the registry, and this checkout builds`;
	const other = built.find((each) => each.name === image.name);
	if (other === undefined) return `${lacking} no ${image.name} image`;
	return `${lacking} ${other.name}:${other.tag}`;
}
