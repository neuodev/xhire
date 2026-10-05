import type { Gateway } from "@/config";

export type GatewayProvider = "deepgram" | "elevenlabs";

// Speech goes through our Cloudflare AI Gateway, for its logs, analytics and spend limits:
// gateway.ai.cloudflare.com/v1/{account}/{gateway}/{provider} stands in for the provider's own
// origin, over HTTP and WebSocket alike. The protocol is whichever the plugin expects as its
// base URL (it derives the other one). The providers' keys still travel in their own headers.
export function gatewayUrl({
	gateway,
	provider,
	protocol,
}: {
	gateway: Gateway;
	provider: GatewayProvider;
	protocol: "https" | "wss";
}): string {
	return `${protocol}://gateway.ai.cloudflare.com/v1/${gateway.accountId}/${gateway.id}/${provider}`;
}

// The gateway is authenticated: every request carries its token, besides the provider's key.
export function gatewayHeaders(gateway: Gateway): Record<string, string> {
	return { "cf-aig-authorization": `Bearer ${gateway.token}` };
}
