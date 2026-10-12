import {
	authServerMetadataHandlerClerk,
	metadataCorsOptionsRequestHandler,
} from "@clerk/mcp-tools/next";

/**
 * RFC 8414 metadata for Clerk's OAuth server. The current MCP spec reads it from Clerk
 * through the protected-resource metadata; older MCP clients look for it here instead.
 */
const handler = authServerMetadataHandlerClerk();
const cors = metadataCorsOptionsRequestHandler();

export { cors as OPTIONS, handler as GET };
