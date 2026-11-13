/** The code that confirms a new browser, after the password. */
import { CODE_PREVIEW, CodeEmail, type CodeProps, codeSubject } from "@/components/code";
import type { Template } from "@/templates";

export default function Login(props: CodeProps) {
	return <CodeEmail purpose="login" {...props} />;
}

/** What `pnpm email dev` previews it with. */
Login.PreviewProps = CODE_PREVIEW;

/** {@link Login} with its subject, for `renderEmail`. */
export const login: Template<CodeProps> = {
	subject: codeSubject("login"),
	body: (props) => <Login {...props} />,
};
