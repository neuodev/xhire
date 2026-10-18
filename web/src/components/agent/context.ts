"use client";

import { createContext, use } from "react";

import type { Item, Phase } from "@/components/agent/items";
import type { AgentSession } from "@/hooks/agent";

/**
 * What a conversation's parts share: its session, its items, where the turn stands, and the title
 * of every job it knows by id (null for an untitled draft; calls.ts, titlesOf).
 */
export type Conversation = {
	session: AgentSession;
	items: Item[];
	phase: Phase;
	titles: Map<string, string | null>;
};

export const ConversationContext = createContext<Conversation | null>(null);

export function useConversation(): Conversation {
	const conversation = use(ConversationContext);
	if (conversation === null) throw new Error("useConversation must be used inside <Conversation>");
	return conversation;
}
