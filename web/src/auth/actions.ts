"use server";

import { route } from "@xhire/common";
import { redirect } from "next/navigation";

import { endSession } from "@/auth/session";

/** Signs out on this browser, then home. */
export async function signOut(): Promise<void> {
	await endSession();
	redirect(route("home"));
}
