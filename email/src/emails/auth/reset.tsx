/** The code that lets a forgotten password be replaced. */
import { CODE_PREVIEW, CodeEmail, type CodeProps, codeSubject } from "@/components/code";
import type { Template } from "@/templates";

/**
 * Says the code sets a new password, then the code, then when it expires (CodeEmail):
 *   "Reset your password" · "Enter this code to set a new password." · 048 213
 */
export default function Reset(props: CodeProps) {
	return <CodeEmail purpose="reset-password" {...props} />;
}

/** What `pnpm email dev` previews it with. */
Reset.PreviewProps = CODE_PREVIEW;

/** {@link Reset} with its subject, for `renderEmail`. */
export const reset: Template<CodeProps> = {
	subject: codeSubject("reset-password"),
	body: (props) => <Reset {...props} />,
};
