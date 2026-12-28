// Test-only starter workflows (the app itself always starts blank,
// docs/07 § 135). Built straight in the database so tests get steps.

import type { AppUser } from "@/lib/auth/get-current-user";
import { db } from "@/lib/db";
import type { StepDef } from "../rules";

export type TemplateStep = Omit<
	StepDef,
	"id" | "position" | "assigneeUserId"
> & {
	description?: string;
	emailSubject?: string;
	emailBody?: string;
};
export type WorkflowTemplate = {
	key: "guest_welcome" | "next_steps" | "blank";
	name: string;
	description: string;
	steps: TemplateStep[];
};

export const TEMPLATES: ReadonlyArray<WorkflowTemplate> = [
	{
		key: "guest_welcome",
		name: "New guest welcome (6 weeks)",
		description:
			"Six weeks of follow-up for first-time guests: a welcome email, a personal call, invitations to a group and a team, and a check-in.",
		steps: [
			{
				name: "Welcome email",
				kind: "email",
				dueAfterDays: 0,
				emailSubject: "So glad you visited, {first_name}!",
				emailBody:
					"Hi {first_name},\n\nThank you for visiting Heart City Church! It was great to have you with us. If you have any questions, just reply to this email. We'd love to hear from you.\n\nSee you Sunday at 10 AM!",
			},
			{
				name: "Personal call or text",
				kind: "task",
				dueAfterDays: 2,
				description:
					"Say thank you for coming, ask how their visit went, and ask how we can pray for them.",
			},
			{
				name: "Week 1 email: next steps",
				kind: "email",
				dueAfterDays: 5,
				emailSubject: "Your next step at Heart City",
				emailBody:
					"Hi {first_name},\n\nWe hope you had a great week! Getting connected is the best way to feel at home. Our groups meet all through the week, and there's a place for everyone.\n\nFind a group in the Heart City app: my.heartcitychurch.net",
			},
			{
				name: "Invite to a group",
				kind: "task",
				dueAfterDays: 7,
				description:
					"Personally invite them to a group that fits them. Offer to meet them there.",
			},
			{
				name: "Week 4 email: serving",
				kind: "email",
				dueAfterDays: 14,
				emailSubject: "There's a place for you to serve",
				emailBody:
					"Hi {first_name},\n\nChurch is better when we serve together. Whether it's greeting, kids, worship or production, there's a team for you.\n\nAsk to join a team in the Heart City app: my.heartcitychurch.net",
			},
			{
				name: "Week 6 check-in",
				kind: "task",
				dueAfterDays: 14,
				description:
					"Check in: are they connected to a group or team? Update their status if they've become a regular.",
			},
		],
	},
	{
		key: "next_steps",
		name: "Next steps",
		description:
			"For someone who asked about baptism, membership or meeting a pastor.",
		steps: [
			{
				name: "Reach out",
				kind: "task",
				dueAfterDays: 2,
				description: "Call or text to set up a time to talk.",
			},
			{
				name: "Meet with a pastor",
				kind: "task",
				dueAfterDays: 14,
			},
			{
				name: "Follow up",
				kind: "task",
				dueAfterDays: 7,
				description: "Make sure their next step happened.",
			},
		],
	},
	{ key: "blank", name: "New workflow", description: "", steps: [] },
];

export async function workflowFromTemplate(
	user: AppUser,
	key: WorkflowTemplate["key"],
): Promise<{ id: string }> {
	const t = TEMPLATES.find((x) => x.key === key) ?? TEMPLATES[2];
	return db.workflow.create({
		data: {
			name: t.name,
			description: t.description || null,
			defaultAssigneeUserId: user.id,
			createdByUserId: user.id,
			steps: {
				create: t.steps.map((s, i) => ({
					position: i,
					name: s.name,
					description: s.description ?? null,
					kind: s.kind,
					dueAfterDays: s.dueAfterDays,
					emailSubject: s.emailSubject ?? null,
					emailBody: s.emailBody ?? null,
				})),
			},
		},
		select: { id: true },
	});
}
