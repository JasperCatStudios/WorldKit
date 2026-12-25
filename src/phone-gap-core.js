/**
 * Why a phone contact writes first (fork), in the words the model gets. Pure, so node can test it.
 *
 * A contact who had never texted used to count as 9999 minutes of silence, so the model was told "You have not talked for
 * 6 days" before the very first message, and texts opened with "seven days!?". A first message now says that it is one, and
 * a silence whose length nobody can tell (the last text belongs to another chat's story) names no number.
 *
 * @param {{ name: string, first: boolean, known: boolean, userLast: boolean, minutes: number, storyIdle: number, idleMin: number }} s
 *   first: there has been no text yet; known: `minutes` is a real length and not a guess
 */
export function initiativeReason({ name, first, known, userLast, minutes, storyIdle, idleMin }) {
    if (first) return `You have never texted ${name} before: this is your very first message to them. Something about the day made you want to write. Nobody has been waiting for an answer, so do not mention a silence, a wait or a number of days.`;
    if (!known) return userLast
        ? `${name} wrote to you last and you never answered. How long ago is not known, so do not name a number of hours or days.`
        : 'Something about the day made you want to write first. How long ago your last texts were is not known, so do not name a number of hours or days.';
    if (userLast) return `${name} wrote to you last and you never answered; ${Math.round(minutes)} minutes have passed.`;
    if (minutes > 60 * 48) return `You have not talked for ${Math.floor(minutes / 1440)} days. You noticed the silence.`;
    if (storyIdle > 45) return `The story you two share has been paused for ${Math.round(storyIdle)} minutes — nothing is moving, and you are getting impatient about it.`;
    if (idleMin > 120) return `${name} has been away for ${Math.round(idleMin / 60)} hours. You are thinking about them.`;
    return `It has been quiet for ${Math.round(minutes)} minutes and something about the day made you want to write first.`;
}
