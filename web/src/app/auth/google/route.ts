/** /auth/google: sends the browser to Google's sign-in page (auth/google.ts). */
import type { NextRequest } from "next/server";

import { startGoogle } from "@/auth/google";

/** Off to Google, to sign in or up (auth/google.ts). */
export function GET(request: NextRequest) {
	return startGoogle(request);
}
