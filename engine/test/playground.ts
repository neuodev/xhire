/**
 * Playground test calls, made through the models as web makes one when the tester joins, for the
 * playground's activities and workflow to read and write:
 *
 *   memoryDb();
 *   const id = await playgroundCall();
 *   await models.playground.byId(id);   // { id, createdBy: TESTER, video: null, failure: null, … }
 */
import {
	DEFAULT_SETUP,
	type PlaygroundCallId,
	PlaygroundCallIdSchema,
	UserIdSchema,
} from "@xhire/common";
import { models } from "@xhire/db/node";

/** The member of our team who makes every call: Galal, by his Clerk id. */
export const TESTER = UserIdSchema.parse("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d");

/** When every call is made, in ms since the epoch. */
export const CREATED_AT = 1_790_000_000_000;

/** A new call's id, fresh every call. */
export function newPlaygroundCallId(): PlaygroundCallId {
	return PlaygroundCallIdSchema.parse(crypto.randomUUID());
}

/** A new call by TESTER, in English on the default voice, in development (no container); its id. */
export async function playgroundCall(): Promise<PlaygroundCallId> {
	const id = newPlaygroundCallId();
	await models.playground.create({
		id,
		createdBy: TESTER,
		locale: "en",
		voice: DEFAULT_SETUP,
		container: null,
		createdAt: CREATED_AT,
	});
	return id;
}
