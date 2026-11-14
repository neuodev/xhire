import { safe } from "@xhire/common";
import { z } from "zod";

/**
 * A value of `schema` as a TEXT column keeps it, in JSON: decoded when a row is read, encoded
 * when one is written. Text that is not JSON, or JSON `schema` rejects, fails the row:
 *
 *   jsonColumn(z.array(z.string()))
 *   decode '["Why that way?"]' → ["Why that way?"]
 *   encode ["Why that way?"]   → '["Why that way?"]'
 *   decode 'Why that way?'     → invalid_format (json)
 */
export function jsonColumn<T extends z.ZodType>(schema: T) {
	return z.codec(z.string(), schema, {
		decode: (text, payload) => {
			const parsed = safe(() => JSON.parse(text));
			if (parsed.succeeded()) return parsed.unwrap();
			payload.issues.push({ code: "invalid_format", format: "json", input: text });
			return z.NEVER;
		},
		encode: (value) => JSON.stringify(value),
	});
}

/**
 * A boolean as an INTEGER column keeps it, 1 or 0: decoded when a row is read, encoded when one
 * is written.
 *   decode 1 → true   encode false → 0
 */
export const flagColumn = z.codec(z.union([z.literal(0), z.literal(1)]), z.boolean(), {
	decode: (flag) => flag === 1,
	encode: (on) => (on ? 1 : 0),
});
