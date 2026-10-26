import { db } from "@/db";
import { type WaitlistEntry, WaitlistEntrySchema } from "@/schemas/waitlist";

/** The companies waiting for an invite (waitlist), one entry per email. */
export class Waitlist {
	/**
	 * Puts an email on the waitlist. An email already on it keeps its first entry, its LinkedIn
	 * and date included, so joining twice, or from a second tab, changes nothing:
	 *   join({ email: " Galal@Xhire.net", linkedin: "galalmohamed" })  → added
	 *   join({ email: "galal@xhire.net", linkedin: "galal" })          → unchanged
	 */
	async join(entry: Omit<WaitlistEntry, "createdAt">): Promise<void> {
		const row = WaitlistEntrySchema.parse({ ...entry, createdAt: Date.now() });
		await db
			.insertInto("waitlist")
			.values(row)
			.onConflict((conflict) => conflict.column("email").doNothing())
			.execute();
	}
}
