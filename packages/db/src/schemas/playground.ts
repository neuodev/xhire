import {
	LOCALES,
	PlaygroundCallIdSchema,
	UserIdSchema,
	VoiceAgentContainerIdSchema,
	VoiceSetupSchema,
} from "@xhire/common";
import { z } from "zod";

import { jsonColumn } from "@/columns";

/**
 * One test call from the admin's playground (playground_calls, 0067_playground_calls.sql): who made
 * it and how it talks, then each step it reached, as each part of the system reports it, so the
 * playground shows which step works and which does not:
 *
 *   created   web, as the tester joins: the voice agent's container woken (null in development)
 *   joined    the agent, once its session started in the room
 *   ended     the agent, once the call closed
 *   recorded  the engine, once Egress finished writing the recordings
 *   video     the engine, once the final video is built; `failure` once a step of it failed
 *
 *   { id: "5d1c…", createdBy: "user_2Z…", locale: "en", voice: DEFAULT_SETUP,
 *     container: "voice-agent-0", createdAt: 1_790_000_000_000, joinedAt: 1_790_000_004_000,
 *     endedAt: 1_790_000_190_000, recordedAt: 1_790_000_200_000,
 *     video: "playground/calls/5d1c…/final.mp4", failure: null }
 */
export const PlaygroundCallSchema = z.strictObject({
	/** The call, and its LiveKit room. */
	id: PlaygroundCallIdSchema,
	/** The member of our team who made it. */
	createdBy: UserIdSchema,
	/** The language it was held in. */
	locale: z.enum(LOCALES),
	/** What it talked through: a pipeline, or a live model. */
	voice: VoiceSetupSchema,
	/** The voice agent container it was seated on; null in development, where none is woken. */
	container: VoiceAgentContainerIdSchema.nullable(),
	/** When it was made, in ms since the epoch. */
	createdAt: z.number().int(),
	/** When the agent's session started in the room; null until it does. */
	joinedAt: z.number().int().nullable(),
	/** When the call closed; null until it does. */
	endedAt: z.number().int().nullable(),
	/** When its recordings were all written; null until they are. */
	recordedAt: z.number().int().nullable(),
	/** Its final video's key in the bucket; null until it is built. */
	video: z.string().min(1).nullable(),
	/** Why building its video failed, as the engine said it; null unless it did. */
	failure: z.string().min(1).nullable(),
});

export type PlaygroundCall = z.infer<typeof PlaygroundCallSchema>;

/** A playground_calls row: a PlaygroundCall with its voice as JSON text, through jsonColumn. */
export const PlaygroundCallRowSchema = PlaygroundCallSchema.extend({
	voice: jsonColumn(VoiceSetupSchema),
});
