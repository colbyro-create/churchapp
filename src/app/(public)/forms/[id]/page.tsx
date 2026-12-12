// A church form anyone can fill in (docs/07 § 64): connect card, serve
// interest, baptism… Signed-in people get their details filled in; forms
// can also require signing in.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { isSignedIn } from "@/lib/auth/signed-in";
import { FormFill } from "@/modules/forms/components/form-fill";
import { getPublicForm, myPrefill } from "@/modules/forms/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Form · Heart City Church" };

export default async function PublicFormPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const form = await getPublicForm(id);
	if (!form) notFound();
	if (form.state === "closed") {
		return (
			<main className="flex flex-col gap-3">
				<h1 className="font-extrabold font-heading text-3xl tracking-tight">
					{form.title}
				</h1>
				<p className="rounded-3xl border border-border bg-card p-5 text-muted-foreground">
					This form isn&rsquo;t open right now. Please check back later or
					contact the church office.
				</p>
			</main>
		);
	}
	const signedIn = await isSignedIn();
	const user = signedIn ? await getCurrentUser() : null;
	const prefill = user ? await myPrefill(user) : {};
	return (
		<main className="flex flex-col gap-6">
			<header className="flex flex-col gap-2">
				<h1 className="font-extrabold font-heading text-3xl tracking-tight sm:text-4xl">
					{form.title}
				</h1>
				{form.description ? (
					<p className="whitespace-pre-line text-muted-foreground">
						{form.description}
					</p>
				) : null}
			</header>
			{form.requireSignIn && !user ? (
				<p className="rounded-3xl border border-border bg-card p-5">
					Please{" "}
					<Link
						href={`/sign-in?next=${encodeURIComponent(`/forms/${form.id}`)}`}
						className="font-semibold text-hc-accent underline"
					>
						log in
					</Link>{" "}
					to fill in this form.
				</p>
			) : (
				<FormFill
					formId={form.id}
					fields={form.fields}
					confirmation={form.confirmationMessage}
					prefill={prefill}
					askAdult={!user && form.makesRecord}
				/>
			)}
		</main>
	);
}
