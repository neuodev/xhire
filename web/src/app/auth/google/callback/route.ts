import type { NextRequest } from "next/server";

import { finishGoogle } from "@/auth/google";

/** Back from Google, to sign the browser in (auth/google.ts). */
export function GET(request: NextRequest) {
	return finishGoogle(request);
}
