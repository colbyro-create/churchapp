import { describe, expect, it } from "vitest";
import { guestPathFor } from "../guest-paths";

describe("guestPathFor", () => {
	it("maps a group or sign-up page to its public version", () => {
		expect(guestPathFor("/my/groups/abc123")).toBe("/join/abc123");
		expect(guestPathFor("/my/groups/abc123/")).toBe("/join/abc123");
		expect(guestPathFor("/my/signups/r_1")).toBe("/signup/r_1");
		expect(guestPathFor("/my/signups/r_1/register")).toBe(
			"/signup/r_1/register",
		);
		expect(guestPathFor("/my/news/christmas-eve")).toBe("/news/christmas-eve");
		expect(guestPathFor("/my/events/e_1")).toBe("/events/e_1");
	});

	it("leaves everything else to the sign-in page", () => {
		expect(guestPathFor("/my/groups")).toBeNull();
		expect(guestPathFor("/my/groups/abc/chat")).toBeNull();
		expect(guestPathFor("/my")).toBeNull();
		expect(guestPathFor("/groups/abc")).toBeNull();
		expect(guestPathFor("/my/groups/../admin")).toBeNull();
		expect(guestPathFor("/my/news")).toBeNull();
		expect(guestPathFor("/my/news/Bad_Slug")).toBeNull();
	});

	it("sends shared group events to their guest page (docs/07 § 112)", () => {
		expect(guestPathFor("/my/group-events/e1")).toBe("/group-events/e1");
		expect(guestPathFor("/my/groups/g1/events/e1")).toBe("/group-events/e1");
		expect(guestPathFor("/my/groups/g1/events")).toBeNull();
	});
});
