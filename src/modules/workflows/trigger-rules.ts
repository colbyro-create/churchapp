// Pure rules for workflow automations (docs/07 § 124): which automations a
// moment matches, who gets added, and how an automation reads in words.

export type TriggerKind =
	| "tag_added"
	| "group_joined"
	| "team_joined"
	| "first_checkin"
	| "new_profile";

export const TRIGGER_KINDS: ReadonlyArray<{
	kind: TriggerKind;
	label: string;
	help: string;
}> = [
	{
		kind: "new_profile",
		label: "Someone new signs up",
		help: "They make their own profile: an event or group sign-up as a guest, a form, the members app, or a new family at the kids desk.",
	},
	{
		kind: "first_checkin",
		label: "A child is checked in for the first time",
		help: "Adds a grown-up from the child's family (one per family), not the child.",
	},
	{
		kind: "tag_added",
		label: "Someone gets a tag",
		help: "By hand, from a form, a group or a registration.",
	},
	{
		kind: "group_joined",
		label: "Someone joins a group",
		help: "When they become a member (after any approval).",
	},
	{
		kind: "team_joined",
		label: "Someone joins a serve team",
		help: "When they're added to a position on the team.",
	},
];

/** The moment that just happened. */
export type TriggerEvent =
	| { kind: "tag_added"; tagId: string; personIds: string[] }
	| { kind: "group_joined"; groupId: string; personIds: string[] }
	| { kind: "team_joined"; ministryId: string; personIds: string[] }
	| { kind: "first_checkin"; childIds: string[]; householdId: string }
	| { kind: "new_profile"; personIds: string[] };

export type TriggerRow = {
	id: string;
	workflowId: string;
	kind: TriggerKind;
	tagId: string | null;
	groupId: string | null;
	ministryId: string | null;
};

/** Does this automation fire for this moment? Group/team left empty = any. */
export function triggerMatches(t: TriggerRow, e: TriggerEvent): boolean {
	if (t.kind !== e.kind) return false;
	switch (e.kind) {
		case "tag_added":
			return t.tagId === e.tagId;
		case "group_joined":
			return t.groupId === null || t.groupId === e.groupId;
		case "team_joined":
			return t.ministryId === null || t.ministryId === e.ministryId;
		default:
			return true;
	}
}

type Grown = {
	personId: string;
	role: "head" | "spouse" | "adult" | "child" | "other";
	isMinor: boolean;
};

/**
 * Who to follow up for a child's first check-in: the household's main
 * person if they're a grown-up, else the first grown-up (head, spouse,
 * adult). Never a child. Null when the family has no grown-up on record.
 */
export function familyContact(
	members: ReadonlyArray<Grown>,
	primaryPersonId: string | null,
): string | null {
	const grown = members.filter((m) => !m.isMinor && m.role !== "child");
	const primary = grown.find((m) => m.personId === primaryPersonId);
	if (primary) return primary.personId;
	const order = ["head", "spouse", "adult", "other"] as const;
	for (const r of order) {
		const m = grown.find((g) => g.role === r);
		if (m) return m.personId;
	}
	return null;
}

/** "Someone gets the tag Baptism class" — names filled in by the caller. */
export function describeTrigger(
	t: Pick<TriggerRow, "kind">,
	names: { tag?: string | null; group?: string | null; team?: string | null },
): string {
	switch (t.kind) {
		case "tag_added":
			return `Someone gets the tag “${names.tag ?? "a tag"}”`;
		case "group_joined":
			return names.group
				? `Someone joins the group “${names.group}”`
				: "Someone joins any group";
		case "team_joined":
			return names.team
				? `Someone joins the serve team “${names.team}”`
				: "Someone joins any serve team";
		case "first_checkin":
			return "A child is checked in for the first time";
		case "new_profile":
			return "Someone new signs up";
	}
}

/** Same automation twice on one workflow isn't allowed. */
export function sameTrigger(
	a: Pick<TriggerRow, "kind" | "tagId" | "groupId" | "ministryId">,
	b: Pick<TriggerRow, "kind" | "tagId" | "groupId" | "ministryId">,
): boolean {
	return (
		a.kind === b.kind &&
		a.tagId === b.tagId &&
		a.groupId === b.groupId &&
		a.ministryId === b.ministryId
	);
}
