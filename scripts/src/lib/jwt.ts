import { createPrivateKey, generateKeyPairSync, type JsonWebKey, sign } from "node:crypto";

export interface SigningKey {
	privateKeyPem: string;
	jwks: { keys: JsonWebKey[] };
}

/** RS256 because Temporal's default token key provider only loads RSA and ECDSA keys. */
export function createSigningKey(kid: string): SigningKey {
	const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
	return {
		privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
		jwks: { keys: [{ ...publicKey.export({ format: "jwk" }), use: "sig", alg: "RS256", kid }] },
	};
}

export function signJwt(
	privateKeyPem: string,
	kid: string,
	claims: Record<string, unknown>,
): string {
	const unsigned = `${encode({ alg: "RS256", typ: "JWT", kid })}.${encode(claims)}`;
	const signature = sign("sha256", Buffer.from(unsigned), createPrivateKey(privateKeyPem));
	return `${unsigned}.${signature.toString("base64url")}`;
}

function encode(value: unknown): string {
	return Buffer.from(JSON.stringify(value)).toString("base64url");
}
