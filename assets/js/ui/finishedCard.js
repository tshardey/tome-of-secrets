/**
 * finishedCard - the one "finished quest" card, shared by Today's Recently finished box
 * and the All-finished list (FinishedListController).
 *
 * Text only (textContent), never innerHTML: book titles and prompts are user data.
 */

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
}

/**
 * "♠ The Glimmering Pools", falling back to the quest type when there's no specific title.
 * @param {{ typeIcon?: string, typeLabel?: string, specific?: string }} summary - describeQuest output
 * @returns {string}
 */
export function questLine(summary) {
    const label = summary.specific || summary.typeLabel;
    return [summary.typeIcon, label].filter(Boolean).join(' ');
}

/**
 * @param {Object} summary - describeQuest(...) output plus `dateLabel` (finishedWhen(...).label)
 * @returns {HTMLLIElement} li.today-done: the book (or quest line), the optional prompt, then
 *   "quest line · date"
 */
export function renderFinishedCard(summary) {
    const item = el('li', 'today-done');
    item.appendChild(el('p', 'today-done__book', summary.book || questLine(summary)));
    if (summary.prompt) item.appendChild(el('p', 'today-done__prompt', summary.prompt));
    const meta = [questLine(summary), summary.dateLabel].filter(Boolean).join(' · ');
    item.appendChild(el('p', 'today-done__meta', meta));
    return item;
}
