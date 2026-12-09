import { z } from "zod";
import { listRulesSchema } from "./rules";

const name = z
	.string()
	.trim()
	.min(1, "Give the list a name.")
	.max(60, "Keep list names under 60 characters.");

export const createListSchema = z.object({ name, rules: listRulesSchema });
export const updateListSchema = z.object({
	listId: z.string().min(1),
	name,
	rules: listRulesSchema,
});
export const deleteListSchema = z.object({ listId: z.string().min(1) });
