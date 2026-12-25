/**
 * Text that goes into a SillyTavern slash command as a picture prompt (fork).
 *
 * The command parser splits a line at "|" and runs what follows as its own command, so a card's
 * image prompt holding "masterpiece | best quality", or "| /delchat" in a card from somewhere
 * else, ran more than the picture. A "|" becomes a comma, which picture models read the same
 * way, and line breaks become spaces. Nothing else changes, so every other prompt draws as
 * before. Pure: no imports.
 */

/** The prompt part (the unnamed argument, at the end of the command). */
export function slashPromptText(text) {
    return String(text ?? '')
        .replace(/\r?\n/g, ' ')
        .replace(/\s*\|+\s*/g, ', ')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

/** A named argument's value, for putting inside "quotes": as above, with backslashes and quotes escaped. */
export function slashQuotedText(text) {
    return slashPromptText(text).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}
