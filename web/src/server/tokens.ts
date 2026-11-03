"use server";

import { BlogTokenIdSchema, route } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { revalidatePath } from "next/cache";

import { requireManagement } from "@/auth/management";
import { TokenFormSchema } from "@/components/vault/schema";

/**
 * Management's actions on the blog's publishing tokens, from /admin/blog/tokens: the keys other
 * apps (xsocial, any Micropub client) publish to the blog with, each acting as the member who
 * made it. Every export of a "use server" file is a public endpoint the browser can call, so each
 * checks the caller is in management; each reads the page again once it is done.
 */

/**
 * Makes a token named for whose or what it is, as the member, and gives it: the one time anyone
 * sees it, as only its hash is kept.
 *   { form: { name: "Xsocial" } } → "xb_Lr7Wq0aP…"
 */
export async function createBlogToken({ form }: { form: unknown }): Promise<string> {
	const userId = await requireManagement();

	/** The form as the browser sent it, checked again here: { name: "  " } → throws. */
	const { name } = TokenFormSchema.parse(form);

	const { secret } = await models.blog.createToken({ name, userId });
	revalidatePath(route("adminBlogTokens"));
	return secret;
}

/** Revokes a token, as the member: it publishes nothing from then on. */
export async function revokeBlogToken({ id }: { id: string }): Promise<null> {
	const userId = await requireManagement();
	await models.blog.revokeToken({ id: BlogTokenIdSchema.parse(id), userId });
	revalidatePath(route("adminBlogTokens"));
	return null;
}
