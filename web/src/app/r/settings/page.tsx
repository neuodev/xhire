import { requireRecruiter } from "@/auth/recruiter";
import { Preferences } from "@/components/preferences";

// The recruiter's settings: the platform's language and theme.
export default async function SettingsPage() {
	await requireRecruiter();
	return <Preferences />;
}
