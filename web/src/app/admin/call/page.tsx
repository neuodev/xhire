import { route } from "@xhire/common";
import { permanentRedirect } from "next/navigation";

/**
 * /admin/call names no call, so it goes to the list of them, as GitHub's /pull goes to /pulls:
 *   /admin/call → /admin/calls
 */
export default function TestCallPage() {
	permanentRedirect(route("adminCalls"));
}
