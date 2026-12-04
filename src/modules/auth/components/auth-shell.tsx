import { HcLogo } from "@/components/brand/hc-mark";

/** Branded full-screen frame for sign-in and other auth screens. */
export function AuthShell({ children }: { children: React.ReactNode }) {
	return (
		<main className="hc-auth-backdrop flex min-h-dvh flex-col items-center justify-center px-4 py-10 text-white">
			<div className="flex w-full max-w-sm flex-col gap-8">
				<div className="flex flex-col items-center gap-4 text-center">
					<HcLogo markClassName="h-10 w-auto text-hc-teal" />
					<p className="font-serif text-2xl text-white/90 italic">
						There&rsquo;s a place for you here.
					</p>
				</div>
				<div className="rounded-3xl border border-white/10 bg-hc-ink/85 p-6 text-foreground shadow-2xl backdrop-blur sm:p-7">
					{children}
				</div>
				<p className="text-center text-white/60 text-xs">
					Angleton, Texas ·{" "}
					<a
						href="https://heartcitychurch.net"
						className="underline-offset-4 hover:underline"
					>
						heartcitychurch.net
					</a>
				</p>
			</div>
		</main>
	);
}
