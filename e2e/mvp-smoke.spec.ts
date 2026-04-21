// MVP smoke test — the full journey described in docs/01 § "Key workflows":
//
//   1. Admin opens the seeded service, assigns an unassigned team position.
//   2. "Become" the member (via the `dev-auth-as` cookie). Home page lists
//      the pre-seeded Vocalist assignment. Member confirms it.
//   3. Back as admin, verify the Vocalist status now reads Confirmed.
//
// No real auth — this runs against the dev stub with a cookie override. When
// Clerk lands in Phase 8, this test adapts by using Clerk's test helpers
// instead of the cookie.

import { expect, test } from "@playwright/test";

const PLAN_URL = "/services/seed-plan-sunday";

async function setDevAuthAs(
	context: import("@playwright/test").BrowserContext,
	role: "admin" | "planner" | "member",
	baseURL: string,
): Promise<void> {
	await context.addCookies([
		{
			name: "dev-auth-as",
			value: role,
			url: baseURL,
		},
	]);
}

test("planner creates plan content; member confirms; admin verifies", async ({
	page,
	context,
	baseURL,
}) => {
	expect(baseURL, "baseURL must be set by playwright.config.ts").toBeTruthy();
	const base = baseURL as string;

	// ─── Act 1: admin assigns Mike Thompson to Guitarist ──────────────────
	await setDevAuthAs(context, "admin", base);
	await page.goto(PLAN_URL);

	await expect(page.getByRole("heading", { name: "Sunday AM" })).toBeVisible();

	// The seed has 2 assignments (Worship Leader + Vocalist). Guitarist is
	// open — pick it from the assign form.
	await page
		.getByRole("combobox", { name: "Team position" })
		.selectOption({ label: "Guitarist" });
	await page
		.getByRole("combobox", { name: "Person" })
		.selectOption({ label: "Thompson, Mike" });
	// Exact match — the unassign buttons have aria-label "Unassign" and would
	// substring-match "Assign".
	await page.getByRole("button", { name: "Assign", exact: true }).click();

	// After the form action reloads the page, a Guitarist row should appear.
	await expect(page.getByText("Guitarist").first()).toBeVisible();
	await expect(
		page.getByRole("listitem").filter({ hasText: "Guitarist" }),
	).toContainText("Mike Thompson");

	// ─── Act 2: member lands on home, confirms their Vocalist assignment ──
	await setDevAuthAs(context, "member", base);
	await page.goto("/");

	await expect(
		page.getByRole("heading", { name: "My upcoming assignments" }),
	).toBeVisible();

	// The member is pre-seeded to Vocalist on Sunday AM. The home list should
	// show exactly that.
	const assignmentRow = page.getByRole("listitem").filter({
		hasText: "Sunday AM",
	});
	await expect(assignmentRow).toBeVisible();
	await expect(assignmentRow).toContainText("Vocalist");
	await expect(assignmentRow).toContainText("Unconfirmed");

	await assignmentRow.getByRole("button", { name: "Confirm" }).click();

	// Post-action: the status pill should now read Confirmed, and the
	// Confirm button is hidden (the UI only shows actions that would
	// change state).
	await expect(
		page.getByRole("listitem").filter({ hasText: "Sunday AM" }),
	).toContainText("Confirmed");

	// ─── Act 3: admin re-verifies on the plan page ────────────────────────
	await setDevAuthAs(context, "admin", base);
	await page.goto(PLAN_URL);

	const vocalistRow = page.getByRole("listitem").filter({
		hasText: "Vocalist",
	});
	await expect(vocalistRow).toContainText("Dev Member");
	await expect(vocalistRow).toContainText("Confirmed");
});
