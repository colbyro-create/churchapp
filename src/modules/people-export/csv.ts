// CSV writing. Pure; unit-tested.
//
// Spreadsheet safety: a cell that starts with = + - @ (or a tab / carriage
// return) can run as a formula when opened in Excel or Google Sheets, so
// those cells get a leading apostrophe ("CSV injection").

const RISKY_START = /^[=+\-@\t\r]/;

export function safeCell(value: string): string {
	return RISKY_START.test(value) ? `'${value}` : value;
}

function quote(value: string): string {
	return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Rows → CSV text (CRLF line endings, BOM so Excel reads UTF-8). */
export function toCsv(rows: string[][]): string {
	return `﻿${rows.map((r) => r.map((c) => quote(safeCell(c))).join(",")).join("\r\n")}\r\n`;
}
