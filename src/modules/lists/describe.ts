import type { ListRules } from "./rules";
import { describeRules } from "./rules";

export function summarize(
	rules: ListRules,
	opts: {
		tags: { id: string; name: string }[];
		statuses: { id: string; name: string }[];
	},
): string[] {
	return describeRules(rules, {
		tags: new Map(opts.tags.map((t) => [t.id, t.name])),
		statuses: new Map(opts.statuses.map((s) => [s.id, s.name])),
	});
}
