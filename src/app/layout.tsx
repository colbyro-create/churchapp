import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
	variable: "--font-geist-sans",
	subsets: ["latin"],
});

const geistMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
});

export const metadata: Metadata = {
	title: "Church App",
	description:
		"Single-church management — service planning, directory, and more.",
};

// ClerkProvider requires `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` to initialize.
// When the key is absent (early dev, Playwright e2e with dev-stub only) we
// skip the provider and render the app directly — any Clerk UI (SignOutButton,
// SignIn, etc.) is already gated on `user.clerkId` or dedicated routes, so
// it's never rendered in this mode.
function AuthProvider({ children }: { children: React.ReactNode }) {
	if (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
		return <ClerkProvider>{children}</ClerkProvider>;
	}
	return <>{children}</>;
}

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<AuthProvider>
			<html
				lang="en"
				className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
			>
				<body className="flex min-h-full flex-col">{children}</body>
			</html>
		</AuthProvider>
	);
}
