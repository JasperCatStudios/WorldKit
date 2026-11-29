// Render and swipe events can fire before SillyTavern has finished the story request.
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
let pending = Promise.resolve();

/** Serialize tracker reads and writes after the story request finishes. */
export function queueAfterReply(task, isCurrent) {
    const work = pending.then(async () => {
        await sleep(600);
        for (let attempt = 0; attempt < 180 && isCurrent(); attempt++) {
            const stop = document.getElementById('mes_stop');
            if (!stop || getComputedStyle(stop).display === 'none') return task();
            await sleep(500);
        }
        if (isCurrent()) throw new Error('Timed out waiting for the story reply to finish.');
    });
    pending = work.catch(() => {});
    return work;
}

/** A reply can be replaced while waiting for the story or the tracker connection. */
export function isCurrentReply(context, chatId, messageId, message, swipeId) {
    return context.chatId === chatId
        && context.chat?.[messageId] === message
        && (message.swipe_id ?? 0) === swipeId;
}
