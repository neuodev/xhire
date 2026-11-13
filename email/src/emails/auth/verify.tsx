/** The code that confirms the email an account signed up with. */
import { CODE_PREVIEW, CodeEmail, type CodeProps, codeSubject } from "@/components/code";
import type { Template } from "@/templates";

export default function Verify(props: CodeProps) {
	return <CodeEmail purpose="verify-email" {...props} />;
}

/** What `pnpm email dev` previews it with. */
Verify.PreviewProps = CODE_PREVIEW;

/** {@link Verify} with its subject, for `renderEmail`. */
export const verify: Template<CodeProps> = {
	subject: codeSubject("verify-email"),
	body: (props) => <Verify {...props} />,
};
