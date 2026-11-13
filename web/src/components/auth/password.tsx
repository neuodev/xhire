"use client";

import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ComponentProps, useState } from "react";

import { Button } from "@/components/common/button";
import { Input } from "@/components/common/input";
import { textSide } from "@/components/common/saving";
import { Tooltip } from "@/components/common/tooltip";

/**
 * A password's input, hidden as dots until the eye at its end shows it, for checking what was
 * typed; the eye's tooltip says what it does. Like every input, it runs in its text's direction
 * (textSide, as dir="auto" reads it), and the eye goes with it, to the text's end, as an input's
 * save mark does; empty, both follow the page. So the text reads right shown, and the dots, which
 * have no direction of their own, never run under the eye.
 *   "correct horse", either page [••••••••••••       👁]
 *   Arabic text, either page     [👁       ••••••••••••]
 */
export function PasswordInput(
	props: Omit<ComponentProps<typeof Input>, "type" | "className" | "dir">,
) {
	const t = useTranslations("auth");
	const [shown, setShown] = useState(false);
	const label = shown ? t("hidePassword") : t("showPassword");
	const type = shown ? "text" : "password";
	const side = textSide(undefined, props.value);
	return (
		<span className="relative block" dir={side}>
			<Input type={type} dir={side} className="pe-9" {...props} />
			<Tooltip content={label}>
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={label}
					track="show-password"
					onClick={() => setShown(!shown)}
					className="absolute end-1 top-1"
				>
					<EyeIcon shown={shown} />
				</Button>
			</Tooltip>
		</span>
	);
}

/** The eye: open while the password is hidden, to show it; struck through once shown. */
function EyeIcon({ shown }: { shown: boolean }) {
	if (shown) return <EyeOff className="size-3.5" aria-hidden />;
	return <Eye className="size-3.5" aria-hidden />;
}
