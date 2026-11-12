import { translated } from "@/projects/explainer/language";

export type Person = { name: string; role: string; shade: 0 | 1 | 2 };

/**
 * The applicants whose CVs go through the lens, in order; each comes out as one profile row.
 * The same people in both languages, their names written in each.
 */
export const PEOPLE = translated<Person[]>({
	ar: [
		{ name: "هشام عادل", role: "Backend engineer", shade: 0 },
		{ name: "كريم سامي", role: "Frontend engineer", shade: 2 },
		{ name: "ياسر فؤاد", role: "Data engineer", shade: 1 },
		{ name: "عمر حسن", role: "Mobile developer", shade: 0 },
		{ name: "جلال نبيل", role: "DevOps engineer", shade: 2 },
		{ name: "يوسف طارق", role: "Backend engineer", shade: 1 },
		{ name: "ناصر علي", role: "QA engineer", shade: 0 },
		{ name: "مصطفى زكي", role: "Full-stack engineer", shade: 2 },
		{ name: "هاني سعيد", role: "ML engineer", shade: 1 },
		{ name: "خالد منير", role: "Platform engineer", shade: 0 },
	],
	en: [
		{ name: "Hesham Adel", role: "Backend engineer", shade: 0 },
		{ name: "Karim Samy", role: "Frontend engineer", shade: 2 },
		{ name: "Yasser Fouad", role: "Data engineer", shade: 1 },
		{ name: "Omar Hassan", role: "Mobile developer", shade: 0 },
		{ name: "Galal Nabil", role: "DevOps engineer", shade: 2 },
		{ name: "Youssef Tarek", role: "Backend engineer", shade: 1 },
		{ name: "Nasser Ali", role: "QA engineer", shade: 0 },
		{ name: "Mostafa Zaki", role: "Full-stack engineer", shade: 2 },
		{ name: "Hany Saeed", role: "ML engineer", shade: 1 },
		{ name: "Khaled Mounir", role: "Platform engineer", shade: 0 },
	],
});
