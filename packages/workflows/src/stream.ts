import type { SessionId } from "@xhire/common";
import { z } from "zod";

/**
 * The agent's live stream: what a session's page sees while the agent works, before D1 keeps
 * it. Web's Worker holds one Durable Object per session, which hands what the engine
 * publishes to every page watching the session, over a WebSocket. Each publish is a list of
 * messages, one kind each:
 *
 * - delta: a piece of text the model is writing, a reply or its thinking: block `index` of the
 *   turn `draft` names. A turn tried again writes from the start under a new draft, which
 *   replaces the one before.
 * - tool: the model has started calling a tool, its input still on its way.
 * - saved: the session's events up to `seq` are in D1, for the page to read; they replace the
 *   draft, which they hold in full.
 *
 * It carries nothing D1 does not keep but the draft, so a page that misses some (it opened late,
 * its connection dropped) reads D1 and loses only what was being written.
 *
 *   [{ kind: "delta", draft: "4f1c…", index: 1, block: "text", text: "You have three " }]
 *   [{ kind: "saved", seq: 12 }]
 */
export const AgentStreamMessageSchema = z.discriminatedUnion("kind", [
	z.strictObject({
		kind: z.literal("delta"),
		draft: z.string().min(1),
		index: z.int().nonnegative(),
		block: z.enum(["text", "thinking"]),
		text: z.string().min(1),
	}),
	z.strictObject({
		kind: z.literal("tool"),
		draft: z.string().min(1),
		index: z.int().nonnegative(),
		tool: z.string().min(1),
	}),
	z.strictObject({ kind: z.literal("saved"), seq: z.int().positive() }),
]);

export type AgentStreamMessage = z.infer<typeof AgentStreamMessageSchema>;

/** What one publish carries, and one WebSocket message: the messages, in order. */
export const AgentStreamBatchSchema = z.array(AgentStreamMessageSchema).min(1);

/** A message of the turn being written: a delta, or a tool call starting. */
export type AgentStreamDraft = Extract<AgentStreamMessage, { draft: string }>;

/**
 * The turn being written once `messages` arrive, as its messages came: what a page that opens
 * mid-turn is sent first, so it sees what is written so far. A save ends it (D1 holds all of it
 * now), and a new draft replaces the one before (the turn tried again):
 *
 *   [delta try-1 "You have "] + [delta try-1 "three jobs"] → [delta try-1 "You have ", delta try-1 "three jobs"]
 *   [delta try-1 "You have "] + [saved 12]                 → []
 *   [delta try-1 "You have "] + [delta try-2 "You "]       → [delta try-2 "You "]
 */
export function drafted(
	draft: AgentStreamDraft[],
	messages: AgentStreamMessage[],
): AgentStreamDraft[] {
	const saved = messages.map((message) => message.kind).lastIndexOf("saved");
	const fresh = messages.slice(saved + 1).filter(isDraft);
	const kept = saved === -1 ? [...draft, ...fresh] : fresh;
	const last = kept.at(-1);
	if (last === undefined) return [];
	return kept.filter((message) => message.draft === last.draft);
}

function isDraft(message: AgentStreamMessage): message is AgentStreamDraft {
	return message.kind !== "saved";
}

/** Where a session's stream is, on web's Worker: /streams/0b6f2c9e-…. */
export function agentStreamPath(sessionId: SessionId): string {
	return `/streams/${sessionId}`;
}

/** How long a ticket lets a page in, in milliseconds: it connects at once, so a minute is ample. */
export const TICKET_TTL_MS = 60_000;

/** A ticket's parts: the session, when it expires (ms since the epoch), and their signature. */
const TICKET_PARTS = 3;

/** An HMAC-SHA256 signature, in hex: 32 bytes. */
const SIGNATURE = /^[0-9a-f]{64}$/u;

/**
 * A ticket to watch a session's stream, which web hands a page once it has checked the session is
 * the recruiter's, and web's Worker checks before it lets the page in. It names the session and
 * when it expires, signed with the stream's secret, so the Worker needs nothing else to check it:
 *
 *   await signTicket({ sessionId, secret, now: 1_760_800_000_000 })
 *   → "0b6f2c9e-….1760800060000.9f86d081884c7d65…"
 */
export async function signTicket({
	sessionId,
	secret,
	now,
}: {
	sessionId: SessionId;
	secret: string;
	now: number;
}): Promise<string> {
	const claims = `${sessionId}.${now + TICKET_TTL_MS}`;
	const signature = await crypto.subtle.sign("HMAC", await keyOf(secret), encoded(claims));
	return `${claims}.${toHex(new Uint8Array(signature))}`;
}

/**
 * Whether the ticket lets its holder watch the session at `now`: signed with the secret, for
 * this session, and not expired. The signature is checked in constant time (crypto.subtle).
 */
export async function verifyTicket({
	ticket,
	sessionId,
	secret,
	now,
}: {
	ticket: string;
	sessionId: SessionId;
	secret: string;
	now: number;
}): Promise<boolean> {
	const parts = ticket.split(".");
	if (parts.length !== TICKET_PARTS) return false;
	const [session, expires, signature] = parts;
	if (session !== sessionId || signature === undefined || !SIGNATURE.test(signature)) return false;
	if (!(Number(expires) > now)) return false;
	return crypto.subtle.verify(
		"HMAC",
		await keyOf(secret),
		fromHex(signature),
		encoded(`${session}.${expires}`),
	);
}

/** The secret as an HMAC-SHA256 key. */
function keyOf(secret: string): Promise<CryptoKey> {
	return crypto.subtle.importKey("raw", encoded(secret), { name: "HMAC", hash: "SHA-256" }, false, [
		"sign",
		"verify",
	]);
}

/** The text as UTF-8 bytes. */
function encoded(text: string): Uint8Array<ArrayBuffer> {
	return new TextEncoder().encode(text);
}

/** Bytes as lower-case hex: [0x9f, 0x86] → "9f86". */
function toHex(bytes: Uint8Array): string {
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Hex as bytes, two digits each: "9f86" → [0x9f, 0x86]. */
function fromHex(hex: string): Uint8Array<ArrayBuffer> {
	return Uint8Array.from({ length: hex.length / 2 }, (_, at) =>
		Number.parseInt(hex.slice(at * 2, at * 2 + 2), 16),
	);
}
