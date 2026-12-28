// Public pages (docs/07 § 32): no sign-in, no app navigation.
import Link from "next/link";
import { HcLogo } from "@/components/brand/hc-mark";
import { CHURCH_INFO } from "@/modules/calendar/share/church";
import { ViewBeacon } from "@/modules/page-views/components/view-beacon";

export default function PublicLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<div className="flex min-h-full flex-1 flex-col bg-background">
			<header className="border-border border-b">
				<div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3">
					<Link href="/events" aria-label="Heart City Church events">
						<HcLogo />
					</Link>
					<a
						href={`https://${CHURCH_INFO.website}`}
						className="hidden text-muted-foreground text-sm hover:underline sm:inline"
					>
						{CHURCH_INFO.website}
					</a>
				</div>
			</header>
			<div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-6">
				{children}
				<ViewBeacon />
			</div>
			<footer className="border-border border-t px-4 py-5 text-center text-muted-foreground text-sm">
				<p>
					Heart City Church · {CHURCH_INFO.address} · {CHURCH_INFO.serviceTimes}
				</p>
				<p className="mt-2 flex justify-center gap-4">
					<Link href="/privacy" className="hover:underline">
						Privacy
					</Link>
					<Link href="/support" className="hover:underline">
						Help & support
					</Link>
				</p>
			</footer>
		</div>
	);
}
