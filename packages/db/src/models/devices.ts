import type { UserId } from "@xhire/common";

import { hashToken, newToken } from "@/cipher";
import { db } from "@/db";

/** A device token's prefix: "xd_Lr7Wq0aP…". */
const TOKEN_PREFIX = "xd_";

/**
 * The browsers each user confirmed (devices), each known by its token, the device cookie's value,
 * so a password alone signs them in there. One browser keeps one token for every account on it.
 * Only the token's hash is kept.
 *
 *   const token = await devices.confirm({ userId, token: undefined })  → "xd_Lr7Wq0aP…"
 *   await devices.isConfirmed({ userId, token })                       → true
 *   await devices.isConfirmed({ userId: omar, token })                 → false, until Omar confirms it
 */
export class Devices {
	/**
	 * Confirms the browser for the user and gives its token: the one it holds, or a new one for a
	 * browser holding none. Confirming it again changes nothing.
	 */
	async confirm({
		userId,
		token,
	}: {
		userId: UserId;
		/** The token the browser holds; none for a browser no one confirmed yet. */
		token: string | undefined;
	}): Promise<string> {
		const deviceToken = token ?? newToken(TOKEN_PREFIX).token;
		await db
			.insertInto("devices")
			.values({ userId, tokenHash: await hashToken(deviceToken), createdAt: Date.now() })
			.onConflict((conflict) => conflict.doNothing())
			.execute();
		return deviceToken;
	}

	/** Whether the user confirmed the browser holding the token. */
	async isConfirmed({ userId, token }: { userId: UserId; token: string }): Promise<boolean> {
		const row = await db
			.selectFrom("devices")
			.select("userId")
			.where("userId", "=", userId)
			.where("tokenHash", "=", await hashToken(token))
			.executeTakeFirst();
		return row !== undefined;
	}
}
