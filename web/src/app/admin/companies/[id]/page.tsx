import { requireManagement } from "@/auth/management";
import { MemberList } from "@/components/admin/members";
import { listMembers } from "@/server/companies";
import { requireParams } from "@/server/params";

/** The first page of members starts at the first one. */
const FIRST_MEMBER = 0;

/** A company's members, for management, as a list that loads more as it scrolls. */
export default async function CompanyMembersPage({ params }: { params: Promise<{ id: string }> }) {
	await requireManagement();
	const { id } = await requireParams("adminCompany", params);
	const initial = await listMembers({ orgId: id, from: FIRST_MEMBER });
	return <MemberList companyId={id} initial={initial} />;
}
