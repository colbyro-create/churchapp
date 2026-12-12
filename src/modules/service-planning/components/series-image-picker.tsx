"use client";

// Series art picker (docs/07 § 62).

import { WideImagePicker } from "@/components/media/wide-image-picker";
import {
	removeSeriesImageAction,
	uploadSeriesImageAction,
} from "../series-actions";

export function SeriesImagePicker({
	seriesId,
	hasImage,
}: {
	seriesId: string;
	hasImage: boolean;
}) {
	return (
		<WideImagePicker
			id={seriesId}
			idField="seriesId"
			hasImage={hasImage}
			note="Shows on every week of this series."
			upload={uploadSeriesImageAction}
			remove={removeSeriesImageAction}
		/>
	);
}
