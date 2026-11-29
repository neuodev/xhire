/** /auth/google/callback: where Google sends the browser back with its code (auth/google.ts). */
import type { NextRequest } from "next/server";

import { finishGoogle } from "@/auth/google";

/** Back from Google, to sign the browser in (auth/google.ts). */
export function GET(request: NextRequest) {
	return finishGoogle(request);
}
