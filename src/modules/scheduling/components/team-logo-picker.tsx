"use client";

// Upload a team's own logo (docs/07 § 88): cropped square on the device.

import { WideImagePicker } from "@/components/media/wide-image-picker";
import { removeTeamLogoAction, uploadTeamLogoAction } from "../look-actions";

export function TeamLogoPicker({
	teamId,
	hasImage,
}: {
	teamId: string;
	hasImage: boolean;
}) {
	return (
		<WideImagePicker
			id={teamId}
			idField="teamId"
			hasImage={hasImage}
			square
			note="Your logo shows instead of the icon."
			upload={uploadTeamLogoAction}
			remove={removeTeamLogoAction}
		/>
	);
}
