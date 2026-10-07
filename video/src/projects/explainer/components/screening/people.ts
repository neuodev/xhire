export type Person = { name: string; role: string; shade: 0 | 1 | 2 };

// The applicants whose CVs go through the lens, in order; each comes out as one profile row.
export const PEOPLE: Person[] = [
	{ name: "منى عادل", role: "Backend engineer", shade: 0 },
	{ name: "كريم سامي", role: "Frontend engineer", shade: 2 },
	{ name: "ياسمين فؤاد", role: "Data engineer", shade: 1 },
	{ name: "عمر حسن", role: "Mobile developer", shade: 0 },
	{ name: "سارة نبيل", role: "DevOps engineer", shade: 2 },
	{ name: "يوسف طارق", role: "Backend engineer", shade: 1 },
	{ name: "نورهان علي", role: "QA engineer", shade: 0 },
	{ name: "مصطفى زكي", role: "Full-stack engineer", shade: 2 },
	{ name: "هبة سعيد", role: "ML engineer", shade: 1 },
	{ name: "خالد منير", role: "Platform engineer", shade: 0 },
];
