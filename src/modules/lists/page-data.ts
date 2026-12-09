// Shared loaders for the saved-list pages.
import "server-only";
import type { AppUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { listMembershipStatuses } from "@/modules/people/queries";
import { listTags } from "@/modules/tags/queries";
import { rulesFromForm } from "./form";
import { EMPTY_RULES, type ListRules, listRulesSchema } from "./rules";

export async function ruleOptions(user: AppUser) {
	const [tags, statuses] = await Promise.all([
		can(user, "tags.read") ? listTags(user) : Promise.resolve([]),
		listMembershipStatuses(user),
	]);
	return {
		tags: tags.map((t) => ({ id: t.id, name: t.name })),
		statuses,
		showChildren: can(user, "people.read_minors"),
	};
}

type Params = Record<string, string | string[] | undefined>;

function toSearch(params: Params): URLSearchParams {
	const p = new URLSearchParams();
	for (const [k, v] of Object.entries(params)) {
		for (const one of Array.isArray(v) ? v : v === undefined ? [] : [v]) {
			p.append(k, one);
		}
	}
	return p;
}

/** Rules from the address bar (Preview), or null when there are none. */
export function rulesFromParams(
	params: Params,
): { rules: ListRules; name: string } | null {
	const p = toSearch(params);
	const keys = [...p.keys()].filter((k) => k !== "listId");
	if (keys.length === 0) return null;
	const parsed = listRulesSchema.safeParse(rulesFromForm(p));
	return {
		rules: parsed.success ? parsed.data : EMPTY_RULES,
		name: p.get("name") ?? "",
	};
}
