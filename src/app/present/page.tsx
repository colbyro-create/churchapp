// Heart City Present home (docs/07 § 125): pick the service to run.
import {
	ArrowLeft,
	Image as ImageIcon,
	Music,
	Play,
	Smartphone,
	Tablet,
	Zap,
} from "lucide-react";
import Link from "next/link";
import { HcMark } from "@/components/brand/hc-mark";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { can } from "@/lib/auth/permissions";
import { getQuickTitle, listPresentPlans } from "@/modules/present/queries";
import { comingUp, QUICK_SHOW_ID } from "@/modules/present/quick";

export default async function PresentHome({
	searchParams,
}: {
	searchParams: Promise<{ all?: string }>;
}) {
	const user = await getCurrentUser();
	const all = (await searchParams).all === "1";
	const [plans, quickTitle] = await Promise.all([
		listPresentPlans(user),
		getQuickTitle(user),
	]);
	const edit = can(user, "present.edit");
	const upcoming = plans.filter((p) => !p.isPast);
	const { shown: next, hidden } = comingUp(upcoming, all);
	const past = plans.filter((p) => p.isPast);
	const pill =
		"inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 font-semibold text-sm hover:bg-white/15";
	const row = (p: (typeof plans)[number], first: boolean) => (
		<li key={p.id} className="flex flex-col gap-1">
			<Link
				href={`/present/${p.id}`}
				className={`flex items-center gap-4 rounded-2xl p-4 ${first ? "bg-[#016E82] hover:bg-[#0197B2]" : "bg-white/5 hover:bg-white/10"}`}
			>
				<span
					className={`flex size-12 shrink-0 items-center justify-center rounded-full ${first ? "bg-white text-[#016E82]" : "bg-white/10"}`}
				>
					<Play className="size-5" aria-hidden="true" />
				</span>
				<span className="min-w-0 flex-1">
					<span className="block truncate font-semibold text-lg">
						{p.title}
					</span>
					<span className="block truncate text-sm text-white/70">
						{p.when} · {p.items} {p.items === 1 ? "item" : "items"}
					</span>
				</span>
			</Link>
			{first ? (
				<div className="flex flex-wrap gap-2 pl-2">
					<Link href={`/present/${p.id}/preach`} className={pill}>
						<Tablet className="size-4" aria-hidden="true" />
						Preach (iPad)
					</Link>
					<Link href={`/present/${p.id}/remote`} className={pill}>
						<Smartphone className="size-4" aria-hidden="true" />
						Remote (phone)
					</Link>
				</div>
			) : null}
		</li>
	);
	return (
		<main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8">
			<header className="flex flex-wrap items-center gap-3">
				<HcMark className="h-8 w-auto text-[#0197B2]" title="" />
				<h1 className="flex-1 font-bold font-heading text-2xl">
					Heart City Present
				</h1>
				<Link href="/services" className={pill}>
					<ArrowLeft className="size-4" aria-hidden="true" />
					Leader app
				</Link>
			</header>
			<Link
				href={`/present/${QUICK_SHOW_ID}`}
				className="flex items-center gap-4 rounded-2xl border border-white/25 border-dashed p-4 hover:bg-white/5"
			>
				<span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white/10">
					<Zap className="size-5" aria-hidden="true" />
				</span>
				<span className="min-w-0 flex-1">
					<span className="block truncate font-semibold text-lg">
						{quickTitle}
					</span>
					<span className="block text-sm text-white/70">
						Always here — put up any media, words or verse, no plan needed
					</span>
				</span>
			</Link>
			<section className="flex flex-col gap-3">
				<h2 className="font-semibold text-white/70">Coming up</h2>
				{next.length ? (
					<ol className="flex flex-col gap-2">
						{next.map((p, i) => row(p, i === 0))}
					</ol>
				) : null}
				{hidden > 0 ? (
					<Link href="/present?all=1" className={`${pill} self-start`}>
						Show all ({upcoming.length})
					</Link>
				) : all && upcoming.length > 4 ? (
					<Link href="/present" className={`${pill} self-start`}>
						Show the next 4 only
					</Link>
				) : null}
				{next.length ? null : (
					<p className="rounded-2xl border border-white/15 border-dashed p-6 text-center text-white/60">
						No services planned yet. Make a plan in the leader app under
						Services.
					</p>
				)}
			</section>
			{past.length ? (
				<section className="flex flex-col gap-3">
					<h2 className="font-semibold text-white/70">Recent</h2>
					<ol className="flex flex-col gap-2">
						{past.map((p) => row(p, false))}
					</ol>
				</section>
			) : null}
			{edit ? (
				<div className="flex flex-wrap gap-2">
					<Link href="/slides/songs" className={pill}>
						<Music className="size-4" aria-hidden="true" />
						Songs
					</Link>
					<Link href="/slides/media" className={pill}>
						<ImageIcon className="size-4" aria-hidden="true" />
						Media library
					</Link>
					<Link href="/slides/looks" className={pill}>
						Slide looks
					</Link>
				</div>
			) : null}
			<p className="text-sm text-white/50">
				On Sunday: open the service, tap Projector and Back wall, drag each
				window onto its screen and tap Full screen. Then use Next (or the arrow
				keys / clicker). Preaching from an iPad? Open Preach on it — your notes
				on the left, the screen on the right — while Present runs on the
				computer.
			</p>
		</main>
	);
}
