/**
 * The portrait on the Tea Time and Share a Meal screens (fork): which part of a picture shows. Pure.
 *
 * On a computer the frame is a tall one beside the table, 5 wide to 8 high, and up to 1 to 2 on a large screen. On a phone it is a square on the guest's card.
 * The picture fills the frame, so its edges can be cut off: a tall picture has the face near its top, a wide one nearer its middle.
 * docs/ACTIVITIES.md gives the sizes that need no cutting ("Portraits for Tea Time and Share a Meal"); keep the two in step.
 */

/** What to make a new picture at. */
export const HOST_PORTRAIT_SIZE = Object.freeze({ width: 800, height: 1200 });

/** @returns {{ computer: string, phone: string }} CSS object-position for a picture of this size. */
export function hostPortraitFocus(width, height) {
    const shape = Number(width) / Number(height);
    if (!(shape > 0) || !Number.isFinite(shape)) return { computer: '50% 12%', phone: '50% 12%' };
    if (shape < 0.62) return { computer: '50% 3%', phone: '50% 3%' };
    if (shape < 0.9) return { computer: '50% 12%', phone: '50% 32%' };
    if (shape > 1.15) return { computer: '50% 28%', phone: '50% 28%' };
    return { computer: '50% 12%', phone: '50% 12%' };
}

/** The picture those screens show for a card: its own one for them, else its ordinary portrait. */
export function hostPortraitOf(card) {
    return String(card?.teaPortrait || card?.imageUrl || '');
}
