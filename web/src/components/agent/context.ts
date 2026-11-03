"use client";

import type { JobId } from "@xhire/common";
import { createContext, use } from "react";

import type { Item, Phase } from "@/components/agent/items";
import type { AgentSession } from "@/hooks/agent";

/**
 * How a conversation lays itself out: roomy on the agent's own page (`page`), compact in the
 * panel beside another page (`panel`), where the room is a column a third as wide.
 */
export type ConversationLook = "page" | "panel";

/**
 * What a conversation's parts share: its session, its items, where the turn stands, the title of
 * every job it knows by id (null for an untitled draft; calls.ts, titlesOf), and its look.
 */
export type Conversation = {
	session: AgentSession;
	items: Item[];
	phase: Phase;
	titles: Map<JobId, string | null>;
	look: ConversationLook;
};

/** The conversation, for its parts under <Conversation>; null outside it. */
export const ConversationContext = createContext<Conversation | null>(null);

/** The conversation the part sits in; throws outside <Conversation>, a mistake in the layout. */
export function useConversation(): Conversation {
	const conversation = use(ConversationContext);
	if (conversation === null) throw new Error("useConversation must be used inside <Conversation>");
	return conversation;
}
