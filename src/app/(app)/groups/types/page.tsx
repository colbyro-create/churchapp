import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import {
	saveGroupTypeFormAction,
	setGroupTypeActiveFormAction,
} from "@/modules/groups/actions";
import { listAllGroupTypes } from "@/modules/groups/queries";

export const metadata: Metadata = { title: "Group types" };
export const dynamic = "force-dynamic";

export default async function GroupTypesPage({
	searchParams,
}: {
	searchParams: Promise<{ msg?: string }>;
}) {
	const user = await getCurrentUser();
	if (!can(user, "group.manage")) notFound();
	const { msg } = await searchParams;
	const types = await listAllGroupTypes(user);
	return (
		<main className="mx-auto flex w-full max-w-2xl flex-col gap-5">
			<Link
				href="/groups"
				className="text-muted-foreground text-sm hover:underline"
			>
				← Groups
			</Link>
			<div>
				<h1 className="font-bold font-heading text-2xl">Group types</h1>
				<p className="text-muted-foreground text-sm">
					Types sort groups in “Find a group” — for example Small Groups,
					Men&apos;s Ministry, Youth.
				</p>
			</div>
			{msg ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 p-3 text-destructive text-sm"
				>
					{msg}
				</p>
			) : null}
			<section className="rounded-3xl border border-border bg-card p-4">
				<h2 className="mb-3 font-semibold text-sm">Add a type</h2>
				<form action={saveGroupTypeFormAction} className="flex flex-col gap-2">
					<Input name="name" required maxLength={80} placeholder="Name" />
					<Input
						name="description"
						maxLength={500}
						placeholder="Short description (optional)"
					/>
					<div>
						<Button type="submit">Add type</Button>
					</div>
				</form>
			</section>
			<ul className="flex flex-col gap-3">
				{types.map((t) => (
					<li
						key={t.id}
						className={`rounded-3xl border border-border bg-card p-4 ${t.isActive ? "" : "opacity-70"}`}
					>
						<form
							action={saveGroupTypeFormAction}
							className="flex flex-col gap-2"
						>
							<input type="hidden" name="id" value={t.id} />
							<Input
								name="name"
								required
								maxLength={80}
								defaultValue={t.name}
								aria-label="Type name"
							/>
							<Input
								name="description"
								maxLength={500}
								defaultValue={t.description ?? ""}
								placeholder="Short description (optional)"
								aria-label="Type description"
							/>
							<div>
								<Button type="submit" size="sm" variant="outline">
									Save
								</Button>
							</div>
						</form>
						<form action={setGroupTypeActiveFormAction} className="mt-2">
							<input type="hidden" name="id" value={t.id} />
							<input
								type="hidden"
								name="isActive"
								value={t.isActive ? "false" : "true"}
							/>
							<Button type="submit" size="sm" variant="ghost">
								{t.isActive ? "Archive" : "Bring back"}
							</Button>
						</form>
					</li>
				))}
			</ul>
		</main>
	);
}
