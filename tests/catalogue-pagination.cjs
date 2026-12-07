const assert = require('node:assert/strict');

const PAGE_SIZE = 24;

async function assertFirstPage(page, total) {
  assert.equal(await page.locator('.book').count(), Math.min(total, PAGE_SIZE));
  assert.equal(await page.locator('#moreBooksPanel').isVisible(), total > PAGE_SIZE);
  assert.match(await page.locator('#stats').innerText(), new RegExp('\\b' + total + '\\b'));
}

async function showAllBooks(page, total) {
  await assertFirstPage(page, total);
  const books = page.locator('.book');
  let shown = await books.evaluateAll(cards => cards.map(card => card.dataset.id));
  while (shown.length < total) {
    await page.locator('#moreBooks').click();
    const next = await books.evaluateAll(cards => cards.map(card => card.dataset.id));
    assert.equal(next.length, Math.min(shown.length + PAGE_SIZE, total));
    assert.deepEqual(next.slice(0, shown.length), shown, 'loading more must preserve the preceding books in order');
    shown = next;
  }
  assert.equal(new Set(shown).size, total);
  assert(!await page.locator('#moreBooksPanel').isVisible());
  return shown;
}

module.exports = {assertFirstPage, showAllBooks};
