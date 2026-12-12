import { ClipboardList } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { createFormFormAction } from "@/modules/forms/actions";
import { listForms } from "@/modules/forms/queries";
import { TEMPLATES } from "@/modules/forms/rules";
import { Done, Msg } from "@/modules/service-planning/components/plan-ui";

export const dynamic = "force-dynamic";

export default async function FormsPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string; done?: string }>;
}) {
	const user = await getCurrentUser();
	const manage = can(user, "forms.manage");
	const read = can(user, "forms.submissions");
	if (!manage && !read) notFound();
	const { msg, done } = await searchParams;
	const forms = await listForms(user);

	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/people"
				className="text-muted-foreground text-sm hover:underline"
			>
				← People
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">Forms</h1>
				<p className="text-muted-foreground text-sm">
					Connect cards, serve interest, baptism sign-ups and anything else.
					Share the link anywhere. Answers come in here, and a new person gets a
					Visitor record.
				</p>
			</div>
			<Msg msg={msg} />
			<Done msg={done} />

			{forms.length === 0 ? (
				<p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground text-sm">
					No forms yet.
				</p>
			) : (
				<ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
					{forms.map((f) => (
						<li key={f.id}>
							<Link
								href={
									manage
										? `/people/forms/${f.id}`
										: `/people/forms/${f.id}/responses`
								}
								className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50"
							>
								<ClipboardList
									className="size-5 shrink-0 text-primary"
									aria-hidden
								/>
								<div className="min-w-0 flex-1">
									<p className="truncate font-medium">{f.title}</p>
									<p className="truncate text-muted-foreground text-xs">
										{f.isOpen ? "Open" : "Closed"}
										{f.requireSignIn ? " · Sign-in needed" : ""} · {f.total}{" "}
										{f.total === 1 ? "response" : "responses"}
									</p>
								</div>
								{f.fresh > 0 ? (
									<span className="shrink-0 rounded-full bg-primary px-2 py-0.5 font-medium text-primary-foreground text-xs">
										{f.fresh} new
									</span>
								) : null}
							</Link>
						</li>
					))}
				</ul>
			)}

			{manage ? (
				<section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
					<h2 className="font-semibold">Make a form</h2>
					<p className="text-muted-foreground text-sm">
						Start from one of these. You can change every question after.
					</p>
					<div className="grid gap-2 sm:grid-cols-2">
						{TEMPLATES.map((t) => (
							<form key={t.key} action={createFormFormAction}>
								<input type="hidden" name="template" value={t.key} />
								<Button
									type="submit"
									variant="outline"
									className="h-auto w-full flex-col items-start gap-0.5 whitespace-normal py-3 text-left"
								>
									<span className="font-medium">
										{t.key === "blank" ? "Blank form" : t.title}
									</span>
									<span className="font-normal text-muted-foreground text-xs">
										{t.fields.length === 0
											? "Start from nothing"
											: `${t.fields.length} questions`}
									</span>
								</Button>
							</form>
						))}
					</div>
				</section>
			) : null}
		</main>
	);
}
