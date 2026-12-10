// Server actions for duplicate merge (docs/07 § 46). people.merge only.

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionError } from "@/lib/actions/result";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { _dismissDuplicate, _mergePeople } from "./merge";
import { MERGE_FIELDS } from "./plan";

const str = (f: FormData, k: string) => {
	const v = f.get(k);
	return typeof v === "string" ? v : "";
};

function fail(err: unknown, to: string): never {
	const e = toActionError(err);
	if (e.error.code === "FORBIDDEN" || e.error.code === "UNKNOWN") throw err;
	redirect(
		`${to}${to.includes("?") ? "&" : "?"}msg=${encodeURIComponent(e.error.message)}`,
	);
}

export async function mergePeopleFormAction(formData: FormData): Promise<void> {
	const user = await getCurrentUser();
	const keepId = str(formData, "keepId");
	const otherId = str(formData, "otherId");
	const choices = Object.fromEntries(
		MERGE_FIELDS.map((f) => [f, str(formData, `choice_${f}`) || "keep"]),
	);
	const back = `/people/merge?keep=${encodeURIComponent(keepId)}&other=${encodeURIComponent(otherId)}`;
	try {
		await _mergePeople(user, { keepId, otherId, choices });
	} catch (err) {
		fail(err, back);
	}
	revalidatePath("/people", "layout");
	redirect(`/people/${keepId}?merged=1`);
}

export async function dismissDuplicateFormAction(
	formData: FormData,
): Promise<void> {
	const user = await getCurrentUser();
	const person = str(formData, "person");
	const back = person
		? `/people/duplicates?person=${encodeURIComponent(person)}`
		: "/people/duplicates";
	try {
		await _dismissDuplicate(user, {
			aId: str(formData, "aId"),
			bId: str(formData, "bId"),
		});
	} catch (err) {
		fail(err, back);
	}
	revalidatePath("/people/duplicates");
	redirect(back);
}
