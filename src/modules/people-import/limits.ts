/** Largest file the importer accepts, in rows (a few thousand people). */
export const MAX_IMPORT_ROWS = 5000;
/** Rows written per server call (each call is one transaction). */
export const IMPORT_BATCH_SIZE = 200;
