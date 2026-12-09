// Form fields ⇄ list rules. Shared by the rules form, the server actions and
// the "Preview" (GET) path, so all three read the same field names.

import { EMPTY_RULES, type ListRules } from "./rules";

type Getter = { get(name: string): unknown; getAll(name: string): unknown[] };

function strings(src: Getter, name: string): string[] {
	return src
		.getAll(name)
		.filter((v): v is string => typeof v === "string" && v !== "");
}
function one(src: Getter, name: string): string {
	const v = src.get(name);
	return typeof v === "string" ? v : "";
}
function intOrNull(v: string): number | null {
	const n = Number.parseInt(v, 10);
	return Number.isFinite(n) ? n : null;
}

/**
 * Unvalidated rules object from form/query fields; pass it through
 * listRulesSchema (the actions do) before trusting it.
 */
export function rulesFromForm(src: Getter): Record<string, unknown> {
	return {
		tagsAll: strings(src, "tagsAll"),
		tagsNone: strings(src, "tagsNone"),
		statusIds: strings(src, "statusIds"),
		ageGroup: one(src, "ageGroup") || "any",
		birthdayMonth: intOrNull(one(src, "birthdayMonth")),
		joinedWithinDays: intOrNull(one(src, "joinedWithinDays")),
		hasEmail: one(src, "hasEmail") || "any",
		inHousehold: one(src, "inHousehold") || "any",
	};
}

/** Rules → query string (for "Preview" links and "Save as list"). */
export function rulesToSearch(rules: ListRules, name?: string): string {
	const p = new URLSearchParams();
	if (name) p.set("name", name);
	for (const id of rules.tagsAll) p.append("tagsAll", id);
	for (const id of rules.tagsNone) p.append("tagsNone", id);
	for (const id of rules.statusIds) p.append("statusIds", id);
	if (rules.ageGroup !== EMPTY_RULES.ageGroup)
		p.set("ageGroup", rules.ageGroup);
	if (rules.birthdayMonth !== null)
		p.set("birthdayMonth", String(rules.birthdayMonth));
	if (rules.joinedWithinDays !== null) {
		p.set("joinedWithinDays", String(rules.joinedWithinDays));
	}
	if (rules.hasEmail !== "any") p.set("hasEmail", rules.hasEmail);
	if (rules.inHousehold !== "any") p.set("inHousehold", rules.inHousehold);
	return p.toString();
}
