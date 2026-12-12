// Allergies + medical notes (docs/07 § 73): input checks.
import { z } from "zod";

const note = (max: number) =>
	z
		.string()
		.max(max, `Keep it under ${max} characters.`)
		.transform((s) => s.replace(/\s+/g, " ").trim() || null);

export const saveMedicalSchema = z.object({
	personId: z.string().min(1).max(64),
	allergies: note(300),
	medicalNotes: note(600),
});

/** Only our own pages, never another site. */
export function safeReturnTo(v: unknown, fallback: string): string {
	return typeof v === "string" &&
		v.startsWith("/") &&
		!v.startsWith("//") &&
		!v.includes("\\") &&
		v.length < 300
		? v
		: fallback;
}
