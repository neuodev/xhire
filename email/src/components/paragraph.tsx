import type { ReactNode } from "react";
import { Text } from "react-email";

/** A paragraph of an email's body, in DESIGN.md's `body-lg`. */
export function Paragraph({ children }: { children: ReactNode }) {
	return <Text className="m-0 font-sans text-body-lg text-body">{children}</Text>;
}
