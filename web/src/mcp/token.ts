import "server-only";

import { MCP_TASKS, OrgIdSchema, safePromise } from "@xhire/common";
import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";

/**
 * The token our LiveKit agent presents to /mcp. Web signs it when it dispatches the agent and
 * verifies it here, so the secret never leaves web; the agent only carries it. It grants one
 * task on one job, nothing else. jose rather than jsonwebtoken: it runs on Web Crypto, which
 * Cloudflare Workers have natively.
 */
const ISSUER = "xhire/web";
const AUDIENCE = "xhire/mcp";

export const AgentClaimsSchema = z.strictObject({
	task: z.enum(MCP_TASKS),
	orgId: OrgIdSchema,
	jobId: z.uuid(),
});

export type AgentClaims = z.infer<typeof AgentClaimsSchema>;

/** The shortest secret HS256 is signed with: 32 characters, 256 bits, as long as its hash. */
const MIN_SECRET_LENGTH = 32;

/** AGENT_TOKEN_SECRET, the key web signs and verifies the token with. */
const SecretSchema = z
	.string()
	.min(MIN_SECRET_LENGTH, `AGENT_TOKEN_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);

/** Read on use, so a missing secret breaks only the agent, not every page. */
function secret(): Uint8Array {
	return new TextEncoder().encode(SecretSchema.parse(process.env.AGENT_TOKEN_SECRET));
}

export async function signAgentToken(claims: AgentClaims): Promise<string> {
	return (
		new SignJWT({ ...claims })
			.setProtectedHeader({ alg: "HS256" })
			.setIssuer(ISSUER)
			.setAudience(AUDIENCE)
			.setIssuedAt()
			// Long enough for one drafting conversation; a reconnect gets a fresh token.
			.setExpirationTime("2h")
			.sign(secret())
	);
}

/**
 * The claims of a valid agent token, or null for anything else (a Clerk OAuth token, an
 * expired or forged one).
 */
export async function verifyAgentToken(token: string): Promise<AgentClaims | null> {
	const verified = await safePromise(
		jwtVerify(token, secret(), { issuer: ISSUER, audience: AUDIENCE, algorithms: ["HS256"] }),
	);
	if (verified.errored()) return null;

	const { task, orgId, jobId } = verified.unwrap().payload;
	const claims = AgentClaimsSchema.safeParse({ task, orgId, jobId });
	return claims.success ? claims.data : null;
}
