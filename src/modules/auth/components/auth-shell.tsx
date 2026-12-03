import Image from "next/image";

/** Branded full-screen frame for sign-in and other auth screens. */
export function AuthShell({ children }: { children: React.ReactNode }) {
	return (
		<main className="hc-auth-backdrop flex min-h-dvh flex-col items-center justify-center px-4 py-10">
			<div className="flex w-full max-w-sm flex-col gap-8">
				<div className="flex flex-col items-center gap-3 text-center">
					<Image
						src="/brand/mark-teal.png"
						alt=""
						width={64}
						height={64}
						priority
						className="size-16"
					/>
					<div>
						<p className="font-extrabold font-heading text-2xl tracking-tight">
							Heart City Church
						</p>
						<p className="mt-1 text-muted-foreground text-sm">
							Welcome home. Sign in to continue.
						</p>
					</div>
				</div>
				<div className="rounded-3xl border bg-card/90 p-6 shadow-xl backdrop-blur sm:p-7">
					{children}
				</div>
				<p className="text-center text-muted-foreground text-xs">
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
