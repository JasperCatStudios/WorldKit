/**
 * WorldKit Cognition: a counter that goes up each time Cognition changes (fork).
 *
 * The Cognition screen keeps a row from one drawing to the next when it looks the same, so open
 * forms and folds survive a reply being read. A row that looks the same can still hold buttons
 * bound to what the chat held when it was drawn (the old store, the person picked then), so every
 * row is stamped with this number: after a change nothing is kept but what someone is using.
 *
 * Bumped where the change is announced, before the announcement, so a redraw straight after a
 * save already sees the new number. Pure, no imports.
 */

let revision = 0;

/** The current number. */
export function cognitionRevision() { return revision; }

/** Counts one change. */
export function bumpCognitionRevision() { revision += 1; return revision; }
