import { answerMetadata } from "@/oauth/metadata";
import { appOrigin } from "@/server/links";

/** Where an MCP client learns who signs it in to /mcp (oauth/metadata.ts). */
export function GET(request: Request): Response {
	return answerMetadata({ request, origin: appOrigin() });
}
