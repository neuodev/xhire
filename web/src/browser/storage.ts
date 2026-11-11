/**
 * Everything the web app keeps in the browser's storage, in one place: each slot names its key, the
 * storage it lives in (localStorage, or sessionStorage for this tab's session alone), and the zod
 * schema its value is written and read through. Nothing else reads or writes the browser's storage,
 * so no two features share a key by mistake, and nothing is trusted as it is kept:
 *
 *   - a value is parsed by its schema before it is written, and again when it is read, as anyone
 *     with the browser can change what is kept: one that does not parse reads as null, and goes;
 *   - storage the browser blocks (a private window, blocked site data) or that is full, and the
 *     server, which has none, never throw: a read is null, and a write is dropped.
 *
 *   browserStorage.starred.write(["theme-dark"]);  browserStorage.starred.read() → ["theme-dark"]
 *   someone keeps "{" under starred-commands        → browserStorage.starred.read() → null
 */
import { type InterviewId, safe, VoiceSetupSchema } from "@xhire/common";
import { CodeSchema } from "@xhire/db/schemas";
import { z } from "zod";

import { ScenarioSchema } from "@/cost/scenario";

/** Which of the browser's storages a slot lives in: kept across visits, or for this tab's session. */
type Area = "local" | "session";

/** One value kept in the browser, under its own key, typed by its schema. */
export type Slot<T> = {
	/** The value kept; null when none is, the storage is off, or what is kept does not parse. */
	read(): T | null;
	/** Keeps the value, checked by the schema first; dropped when the storage is off or full. */
	write(value: T): void;
	/** Forgets the value. */
	remove(): void;
};

/**
 * The browser's storage of the area; null on the server, or where the browser blocks it, as reaching
 * it then throws.
 */
function openArea(area: Area): Storage | null {
	const opened = safe(() => (area === "local" ? localStorage : sessionStorage));
	if (opened.errored()) return null;
	return opened.unwrap();
}

/**
 * What the area keeps under the key, parsed by the schema; null when nothing is kept there, the
 * storage is off, or it does not parse, which is then removed, so it is not read again:
 *   '["theme-dark"]', an array of strings → ["theme-dark"];  "{" → null, and removed
 */
function readValue<S extends z.ZodType>({
	area,
	key,
	schema,
}: {
	area: Area;
	key: string;
	schema: S;
}): z.output<S> | null {
	const storage = openArea(area);
	if (storage === null) return null;
	const kept = safe(() => storage.getItem(key));
	if (kept.errored()) return null;
	const text = kept.unwrap();
	if (text === null) return null;

	/** The text as JSON, then as the schema reads it; anything else is gone. */
	const json = safe(() => JSON.parse(text));
	const parsed = json.succeeded() ? schema.safeParse(json.unwrap()) : null;
	if (parsed?.success) return parsed.data;
	safe(() => storage.removeItem(key));
	return null;
}

/** A slot under the key, in the area, whose value the schema reads and writes. */
function defineSlot<S extends z.ZodType>(slot: {
	area: Area;
	key: string;
	schema: S;
}): Slot<z.output<S>> {
	return {
		read: () => readValue(slot),
		write: (value) => {
			const checked = slot.schema.parse(value);
			safe(() => openArea(slot.area)?.setItem(slot.key, JSON.stringify(checked)));
		},
		remove: () => {
			safe(() => openArea(slot.area)?.removeItem(slot.key));
		},
	};
}

/** Every slot the web app keeps in the browser, each with the one feature that uses it. */
export const browserStorage = {
	/** The command palette's starred commands, by id, first in its list (dev/commands.tsx). */
	starred: defineSlot({ area: "local", key: "starred-commands", schema: z.array(z.string()) }),
	/**
	 * The voice setup picked for calls, as a call dispatches it (hooks/setup.ts); one kept under the
	 * palette's old option ids no longer parses, so the call runs on the default.
	 */
	voice: defineSlot({ area: "local", key: "call-voice", schema: VoiceSetupSchema }),
	/** The pricing simulator's scenario, as last set, until reset (dev/pricing/saved.ts). */
	pricing: defineSlot({ area: "local", key: "pricing-scenario", schema: ScenarioSchema }),
	/** The landing page's sections seen this session, as page#id: "/#hero" (analytics/sections.ts). */
	sections: defineSlot({ area: "session", key: "seen-sections", schema: z.array(z.string()) }),
	/**
	 * An interview's code the server does not have yet, one per language, the latest change last
	 * (components/call/autosave.ts).
	 */
	code: (interviewId: InterviewId) =>
		defineSlot({
			area: "local",
			key: `interview-code:${interviewId}`,
			schema: z.array(CodeSchema),
		}),
};
