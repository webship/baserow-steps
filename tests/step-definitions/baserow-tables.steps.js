'use strict';

// Table step definitions: opening a table of a database, its grid (rows, fields, the count at its foot), the search,
// the filters, the sorts and the hidden fields of a view, adding, editing, expanding and deleting rows, adding and
// deleting fields, and creating, switching and deleting views.
//
// A filter, a sort or a hidden field is saved on the view at once, for every member of the workspace: the scenario's
// end puts the views of the table back (filters, sorts and hidden fields removed), and removes the rows, fields and
// views it named "Webship test ...".
//
// The other step files: baserow-session.steps.js (signing in and out) and baserow-workspaces.steps.js (the workspaces,
// their members and the admin pages).

const { When, Then } = require('@cucumber/cucumber');
const h = require('./baserow-helpers');

/** The grid of the open table, or a readable failure. */
async function gridReady(page) {
  const ready = await h.until(async () => {
    if (/\/login/.test(page.url())) return 'login';
    if (!(await page.locator('.grid-view__left').first().isVisible().catch(() => false))) return '';
    // The grid draws its rows once its first page of rows has come back.
    const loading = await page.locator('.grid-view .loading, .grid-view__loading').first().isVisible().catch(() => false);
    return loading ? '' : 'grid';
  }, h.WAIT.page);
  if (ready === 'login') throw h.failure(page, 'The site asks to sign in instead of showing the table.', { hint: 'Log in first ("Given I am a logged in user with the "member" user").' });
  if (!ready) throw h.failure(page, 'The page shows no grid.', { hint: 'Open a table first ("When I open the table "Orders" of the database "Webship""); a form or a gallery view shows no grid.' });
}

/**
 * What the grid shows: its fields (the primary field first) and its rows, each a map of a field's name to the text of
 * its cell. The grid draws its rows in two halves, the primary field on the left and the other fields on the right,
 * row by row at the same index.
 */
async function grid(page) {
  await gridReady(page);
  return page.evaluate(() => {
    const fold = (s) => String(s || '').replace(/\s+/g, ' ').trim();
    const names = (side) => [...document.querySelectorAll(`.grid-view__${side} .grid-view__head .grid-view__description-name`)].map((e) => fold(e.innerText));
    const rows = (side) => [...document.querySelectorAll(`.grid-view__${side} .grid-view__rows .grid-view__row`)]
      .map((r) => [...r.querySelectorAll(':scope > .grid-view__column')].map((c) => fold(c.innerText)));
    const leftNames = names('left');
    const rightNames = names('right');
    const left = rows('left');
    const right = rows('right');
    const out = [];
    for (let i = 0; i < left.length; i += 1) {
      // The left half's first column is the row's own (its number, its checkbox, its "expand" button).
      const cells = left[i].slice(left[i].length - leftNames.length);
      const row = {};
      leftNames.forEach((n, j) => { row[n] = cells[j] || ''; });
      rightNames.forEach((n, j) => { row[n] = (right[i] || [])[j] || ''; });
      out.push(row);
    }
    return { fields: [...leftNames, ...rightNames], primary: leftNames[0] || '', rows: out };
  });
}

/** The index of the row whose primary field reads a text, or -1. */
async function rowIndex(page, text) {
  const g = await grid(page);
  return g.rows.findIndex((r) => h.same(r[g.primary], text));
}

/** The index of the row whose primary field reads a text, or a readable failure that lists the rows. */
async function needRow(page, text) {
  const i = await h.until(async () => { const n = await rowIndex(page, text); return n >= 0 ? n + 1 : 0; }, h.WAIT.element);
  if (!i) {
    const g = await grid(page);
    throw h.failure(page, `The grid has no row "${text}"; its rows are ${h.quoted(g.rows.map((r) => r[g.primary]))}.`, { hint: 'A row is named by the text of its primary field (the grid\'s first column).' });
  }
  return i - 1;
}

/** The left half's row at an index (the primary field, the row's own buttons). */
function leftRow(page, index) {
  return page.locator('.grid-view__left .grid-view__rows .grid-view__row').nth(index);
}

/** The cell of a field in the row at an index. */
async function cell(page, index, field) {
  const g = await grid(page);
  const name = g.fields.find((f) => h.same(f, field));
  if (!name) throw h.failure(page, `The grid has no field "${field}"; it has ${h.quoted(g.fields)}.`, { hint: 'A field is named as the grid\'s head shows it.' });
  if (name === g.primary) return leftRow(page, index).locator(':scope > .grid-view__column').last();
  const rightNames = g.fields.slice(1);
  return page.locator('.grid-view__right .grid-view__rows .grid-view__row').nth(index).locator(':scope > .grid-view__column').nth(rightNames.indexOf(name));
}

/** The head of a field's column, with its menu's trigger. */
async function fieldHead(page, field) {
  await gridReady(page);
  const head = page.locator('.grid-view__head .grid-view__column').filter({ has: page.locator('.grid-view__description-name', { hasText: h.exactly(field) }) }).first();
  if (!(await head.isVisible().catch(() => false))) {
    const g = await grid(page);
    throw h.failure(page, `The grid has no field "${field}"; it has ${h.quoted(g.fields)}.`, { hint: 'A field is named as the grid\'s head shows it; a hidden field shows no column.' });
  }
  return head;
}

/** Open a field's menu (the arrow beside its name in the grid's head) and return it. */
async function fieldMenu(page, field) {
  await h.closeContexts(page);
  const head = await fieldHead(page, field);
  await head.hover();
  await head.locator('.grid-view__description-icon-trigger').first().click();
  return h.needContext(page, `menu of the field "${field}"`);
}

/** A link of the view's header by its text ("Filter", "Sort", "Hide fields"), counts such as "1 Filter" included. */
function headerLink(page, text) {
  return page.locator('.header .header__filter-link').filter({ hasText: new RegExp(`(^|\\d\\s*)${text}s?\\s*$`, 'i') }).first();
}

/** Wait for the grid's rows to come back after a change of the view (a request to the view's rows). */
async function rowsReloaded(page, action, method, path) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => h.isApi(r, method, path), { timeout: h.WAIT.request }).catch(() => null),
    action(),
  ]);
  if (response) await page.waitForResponse((r) => h.isApi(r, 'GET', '/database/views/grid/'), { timeout: 5000 }).catch(() => {});
  await h.settle(page);
  await gridReady(page);
  return response;
}

/** The name of the view the page shows (the first link of its header). */
async function currentView(page) {
  return h.fold(await page.locator('.header .header__filter-link').first().innerText().catch(() => ''));
}

/** Open the menu of the table's views (the view's name in the header) and return it. */
async function viewsMenu(page) {
  await h.closeContexts(page);
  const link = page.locator('.header .header__filter-link').first();
  if (!(await h.until(() => link.isVisible(), h.WAIT.page))) throw h.failure(page, 'The page shows no table.', { hint: 'Open a table first ("When I open the table "Orders" of the database "Webship"").' });
  await link.click();
  return h.needContext(page, 'menu of the views');
}

/** The names of the table's views in the open menu of the views. */
async function viewNames(menu) {
  return (await menu.locator('.select__items .select__item .select__item-name').allInnerTexts().catch(() => [])).map(h.fold).filter(Boolean);
}

/**
 * Open a table of a database: from the list of the workspaces, the database's card, then the table in the sidebar.
 * The table opens in its first view.
 *
 * Example #1: When I open the table "Orders" of the database "Webship"
 * Example #2: And I open the table "Orders" of the database "Webship"
 * Example #3: When we open the table "Customers" of the database "Shop"
 * Example #4: Given I open the table "Orders" of the database "Webship"
 * Example #5: When open the table "Orders" of the database "Webship"
 *
 * Fails with: The database "Webship" has no table "Invoices"; the sidebar lists "Orders".
 * Hint: A table is named as the sidebar shows it, under its database.
 */
When(/^(I |we )*open the table "([^"]*)" of the database "([^"]*)"$/, async function (pronounCase, table, database) {
  const page = this.page;
  await h.go(page, h.url(this, '/all-workspaces'));
  await h.layoutReady(page);
  const card = page.locator('.workspace-box .item-card').filter({ has: page.locator('.item-card__name', { hasText: h.exactly(database) }) }).first();
  if (!(await h.until(() => card.isVisible(), h.WAIT.page))) {
    const names = (await page.locator('.workspace-box .item-card__name').allInnerTexts().catch(() => [])).map(h.fold);
    throw h.failure(page, `The workspaces have no database "${database}"; they hold ${h.quoted(names)}.`, { hint: 'An account sees the databases of the workspaces it is a member of.' });
  }
  await card.click();
  await h.settle(page);
  const sidebar = page.locator('.sidebar').first();
  const item = sidebar.locator('.tree__sub .tree__link, .tree__sub a').filter({ hasText: h.exactly(table) }).first();
  if (!(await h.until(() => item.isVisible(), h.WAIT.page))) {
    const names = (await sidebar.locator('.tree__sub .tree__link, .tree__sub a').allInnerTexts().catch(() => [])).map(h.fold).filter(Boolean);
    throw h.failure(page, `The database "${database}" has no table "${table}"; the sidebar lists ${h.quoted(names)}.`, { hint: 'A table is named as the sidebar shows it, under its database.' });
  }
  await item.click();
  await h.until(() => /\/database\/\d+\/table\/\d+/.test(page.url()), h.WAIT.page);
  await h.settle(page);
  await h.until(() => page.locator('.header .header__filter-link').first().isVisible(), h.WAIT.page);
});

/**
 * The grid shows this many rows (the rows it has drawn: the rows the view's filters and the search leave).
 *
 * Example #1: Then the grid should show 5 rows
 * Example #2: Then the grid should show 1 row
 * Example #3: And the grid should show 6 rows
 * Example #4: Then the grid should show 0 rows
 * Example #5: And the grid should show 2 rows
 *
 * Fails with: The grid shows 5 rows, not 7.
 * Hint: The view's filters and the search narrow the rows; the build of the site gives "Orders" 5 rows.
 */
Then(/^the grid should show (\d+) rows?$/, async function (count) {
  const want = Number(count);
  let n = 0;
  await h.until(async () => { n = (await grid(this.page)).rows.length; return n === want; }, h.WAIT.element);
  if (n !== want) throw h.failure(this.page, `The grid shows ${n} rows, not ${want}.`, { hint: 'The view\'s filters and the search narrow the rows; the build of the site gives "Orders" 5 rows.' });
});

/**
 * The count at the grid's foot ("5 rows"): the rows of the view, after its filters.
 *
 * Example #1: Then the grid should count 5 rows
 * Example #2: Then the grid should count 1 row
 * Example #3: And the grid should count 6 rows
 * Example #4: Then the grid should count 0 rows
 * Example #5: And the grid should count 3 rows
 *
 * Fails with: The grid's foot reads "5 rows", not 9 rows.
 * Hint: The count is the view's, after its filters.
 */
Then(/^the grid should count (\d+) rows?$/, async function (count) {
  const page = this.page;
  await gridReady(page);
  const want = Number(count);
  const read = async () => h.fold(await page.locator('.grid-view__left .grid-view__foot').first().innerText().catch(() => ''));
  const ok = await h.until(async () => { const m = (await read()).match(/(\d+)\s+rows?/i); return m && Number(m[1]) === want; }, h.WAIT.element);
  if (!ok) throw h.failure(page, `The grid's foot reads "${(await read()).replace(/\s*Summarize.*$/i, '')}", not ${want} rows.`, { hint: 'The count is the view\'s, after its filters.' });
});

/**
 * The grid shows a row whose primary field (the first column) reads a text, or shows none.
 *
 * Example #1: Then the grid should show a row with "Beta Foods"
 * Example #2: Then the grid should not show a row with "Alpha Shop"
 * Example #3: And the grid should show a row with "Webship test order"
 * Example #4: Then the grid should not show a row with "Webship test order"
 * Example #5: And the grid should show a row with "Gamma Tools"
 *
 * Fails with: The grid has no row "Zeta Labs"; its rows are "Alpha Shop", "Beta Foods", "Gamma Tools", "Delta Books", "Epsilon Cafe".
 * Hint: A row is named by the text of its primary field (the grid's first column).
 */
Then(/^the grid should( not)* show a row with "([^"]*)"$/, async function (not, text) {
  const page = this.page;
  const ok = await h.until(async () => ((await rowIndex(page, text)) >= 0) !== Boolean(not), not ? 3000 : h.WAIT.element);
  if (!ok) {
    const g = await grid(page);
    throw h.failure(page, not ? `The grid shows the row "${text}".` : `The grid has no row "${text}"; its rows are ${h.quoted(g.rows.map((r) => r[g.primary]))}.`, { hint: 'A row is named by the text of its primary field (the grid\'s first column).' });
  }
});

/**
 * A row's cell in a field reads a text (a select option's name, a number as shown, a text).
 *
 * Example #1: Then the row with "Beta Foods" should show "Paid" in the field "Status"
 * Example #2: Then the row with "Gamma Tools" should show "300" in the field "Total"
 * Example #3: And the row with "Webship test order" should show "99" in the field "Total"
 * Example #4: Then the row with "Alpha Shop" should show "New" in the field "Status"
 * Example #5: And the row with "Delta Books" should show "45" in the field "Total"
 *
 * Fails with: The row "Beta Foods" shows "Paid" in the field "Status", not "Shipped".
 * Hint: The cell's text is what the grid shows.
 */
Then(/^the row with "([^"]*)" should show "([^"]*)" in the field "([^"]*)"$/, async function (text, expected, field) {
  const page = this.page;
  let shown = '';
  const ok = await h.until(async () => {
    const g = await grid(page);
    const row = g.rows.find((r) => h.same(r[g.primary], text));
    const name = g.fields.find((f) => h.same(f, field));
    if (!row || !name) return false;
    shown = row[name];
    return h.same(shown, expected);
  }, h.WAIT.element);
  if (!ok) {
    await needRow(page, text);
    await cell(page, await rowIndex(page, text), field);
    throw h.failure(page, `The row "${text}" shows "${shown}" in the field "${field}", not "${expected}".`, { hint: 'The cell\'s text is what the grid shows.' });
  }
});

/**
 * A field's column reads these texts, top to bottom (a comma-separated list): the order of the rows.
 *
 * Example #1: Then the field "Customer" should read "Alpha Shop, Beta Foods, Gamma Tools, Delta Books, Epsilon Cafe"
 * Example #2: Then the field "Total" should read "45, 80, 120, 150, 300"
 * Example #3: And the field "Customer" should read "Gamma Tools, Epsilon Cafe, Alpha Shop, Beta Foods, Delta Books"
 * Example #4: Then the field "Status" should read "New, Paid, Shipped, Paid, New"
 * Example #5: And the field "Customer" should read "Beta Foods"
 *
 * Fails with: The field "Customer" reads "Alpha Shop, Beta Foods, Gamma Tools, Delta Books, Epsilon Cafe", not "Epsilon Cafe, Delta Books".
 * Hint: The order is the view's: its sorts, else the order the rows were made in.
 */
Then(/^the field "([^"]*)" should read "([^"]*)"$/, async function (field, expected) {
  const page = this.page;
  const want = h.list(expected);
  let got = [];
  const ok = await h.until(async () => {
    const g = await grid(page);
    const name = g.fields.find((f) => h.same(f, field));
    if (!name) return false;
    got = g.rows.map((r) => r[name]);
    return got.length === want.length && got.every((v, i) => h.same(v, want[i]));
  }, h.WAIT.element);
  if (!ok) {
    const g = await grid(page);
    if (!g.fields.some((f) => h.same(f, field))) throw h.failure(page, `The grid has no field "${field}"; it has ${h.quoted(g.fields)}.`, { hint: 'A field is named as the grid\'s head shows it.' });
    throw h.failure(page, `The field "${field}" reads "${got.join(', ')}", not "${want.join(', ')}".`, { hint: 'The order is the view\'s: its sorts, else the order the rows were made in.' });
  }
});

/**
 * The grid's head shows these fields, in this order (a comma-separated list), or shows a field, or does not.
 *
 * Example #1: Then the grid should have the fields "Customer, Status, Total"
 * Example #2: Then the grid should have the field "Webship test notes"
 * Example #3: And the grid should not have the field "Total"
 * Example #4: Then the grid should not have the field "Webship test notes"
 * Example #5: And the grid should have the fields "Customer, Status"
 *
 * Fails with: The grid has the fields "Customer", "Status", "Total", not "Customer, Total".
 * Hint: A hidden field shows no column; the build of the site gives "Orders" the fields Customer, Status and Total.
 */
Then(/^the grid should( not)* have the fields? "([^"]*)"$/, async function (not, expected) {
  const page = this.page;
  const want = h.list(expected);
  let fields = [];
  const ok = await h.until(async () => {
    fields = (await grid(page)).fields;
    if (not) return want.every((w) => !fields.some((f) => h.same(f, w)));
    if (want.length === 1) return fields.some((f) => h.same(f, want[0]));
    return fields.length === want.length && fields.every((f, i) => h.same(f, want[i]));
  }, not ? 3000 : h.WAIT.element);
  if (!ok) throw h.failure(page, `The grid has the fields ${h.quoted(fields)}, ${not ? 'with' : 'not'} "${want.join(', ')}".`, { hint: 'A hidden field shows no column; the build of the site gives "Orders" the fields Customer, Status and Total.' });
});

/**
 * Search the grid's rows for a text (the search of the header); the grid keeps the rows that hold it. An empty text
 * clears the search. The search is the browser's own: it changes nothing on the site.
 *
 * Example #1: When I search the grid for "Beta"
 * Example #2: When I search the grid for "Gamma"
 * Example #3: And we search the grid for "Paid"
 * Example #4: When I search the grid for ""
 * Example #5: And I search the grid for "300"
 *
 * Fails with: The page shows no grid.
 * Hint: Open a table first ("When I open the table "Orders" of the database "Webship"").
 */
When(/^(I |we )*search the grid for "([^"]*)"$/, async function (pronounCase, text) {
  const page = this.page;
  await gridReady(page);
  await h.closeContexts(page);
  await page.locator('.header__search .header__filter-link').first().click();
  const box = await h.needContext(page, 'search');
  const input = box.locator('input').first();
  await rowsReloaded(page, () => input.fill(text), 'GET', '/database/views/grid/');
  await h.closeContexts(page);
});

/**
 * Add a filter to the view: a field, a comparison as the filter's list names it ("contains", "is", "is not",
 * "higher than", ...), and a value. The filter is saved on the view (the scenario's end removes it).
 *
 * Example #1: When I filter the grid where "Customer" contains "Beta"
 * Example #2: When I filter the grid where "Total" is "higher than" "100"
 * Example #3: And we filter the grid where "Customer" contains "a"
 * Example #4: When I filter the grid where "Customer" is "is" "Gamma Tools"
 * Example #5: And I filter the grid where "Customer" is "doesn't contain" "Shop"
 *
 * Fails with: The list offers no "bigger than"; it offers "is", "is not", "contains", ...
 * Hint: An item is named by the text the list shows.
 */
When(/^(I |we )*filter the grid where "([^"]*)" (?:contains|is "([^"]*)") "([^"]*)"$/, async function (pronounCase, field, comparison, value) {
  const page = this.page;
  await gridReady(page);
  await h.closeContexts(page);
  this.amMade = true;
  await headerLink(page, 'Filter').click();
  const box = await h.needContext(page, 'filters');
  const before = await box.locator('.filters__item').count();
  await h.doAndAwait(page, () => box.getByText(h.exactly('Add filter')).first().click(), 'POST', '/database/views/');
  await h.until(async () => (await box.locator('.filters__item').count()) > before, h.WAIT.element);
  const item = box.locator('.filters__item').last();
  const fieldNow = h.fold(await item.locator('.filters__field .dropdown__selected-text').first().innerText().catch(() => ''));
  if (!h.same(fieldNow, field)) {
    await item.locator('.filters__field .dropdown__selected').first().click();
    await h.doAndAwait(page, () => h.chooseInDropdown(page, field), 'PATCH', '/database/views/filter/');
  }
  const kind = comparison || 'contains';
  const kindNow = h.fold(await item.locator('.filters__type .dropdown__selected-text').first().innerText().catch(() => ''));
  if (!h.same(kindNow, kind)) {
    await item.locator('.filters__type .dropdown__selected').first().click();
    await h.doAndAwait(page, () => h.chooseInDropdown(page, kind), 'PATCH', '/database/views/filter/');
  }
  const input = item.locator('.filters__value input').first();
  if (!(await input.isVisible().catch(() => false))) throw h.failure(page, `The filter "${kind}" of the field "${field}" takes no typed value.`, { hint: 'Use a comparison that takes a text or a number ("contains", "is", "higher than").' });
  await rowsReloaded(page, () => input.fill(value), 'PATCH', '/database/views/filter/');
  await h.closeContexts(page);
});

/**
 * Remove every filter of the view (the bin beside each in the filters' popover).
 *
 * Example #1: When I remove the filters of the grid
 * Example #2: And I remove the filters of the grid
 * Example #3: When we remove the filters of the grid
 * Example #4: Then I remove the filters of the grid
 * Example #5: When remove the filters of the grid
 *
 * Fails with: The page shows no grid.
 * Hint: Open a table first ("When I open the table "Orders" of the database "Webship"").
 */
When(/^(I |we )*remove the filters of the grid$/, async function (pronounCase) {
  const page = this.page;
  await gridReady(page);
  await h.closeContexts(page);
  await headerLink(page, 'Filter').click();
  const box = await h.needContext(page, 'filters');
  for (let i = 0; i < 20; i += 1) {
    const bin = box.locator('.filters__remove').first();
    if (!(await bin.isVisible().catch(() => false))) break;
    await rowsReloaded(page, () => bin.click(), 'DELETE', '/database/views/filter/');
  }
  await h.closeContexts(page);
});

/**
 * Sort the view by a field, from its menu in the grid's head: ascending (A to Z, 1 to 9) or descending. The sort is
 * saved on the view (the scenario's end removes it).
 *
 * Example #1: When I sort the grid by "Total" ascending
 * Example #2: When I sort the grid by "Customer" descending
 * Example #3: And we sort the grid by "Total" descending
 * Example #4: When I sort the grid by "Customer" ascending
 * Example #5: And I sort the grid by "Status" ascending
 *
 * Fails with: The menu of the field "Total" has no sort.
 * Hint: Some kinds of field cannot be sorted.
 */
When(/^(I |we )*sort the grid by "([^"]*)" (ascending|descending)$/, async function (pronounCase, field, order) {
  const page = this.page;
  this.amMade = true;
  const menu = await fieldMenu(page, field);
  const sorts = menu.locator('a, li').filter({ hasText: /^\s*Sort\b/ });
  const n = await sorts.count();
  if (n < 2) throw h.failure(page, `The menu of the field "${field}" has no sort.`, { hint: 'Some kinds of field cannot be sorted.' });
  // The menu offers the two orders, ascending first; each item is the innermost one that reads "Sort ...".
  const items = [];
  for (let i = 0; i < n; i += 1) {
    const it = sorts.nth(i);
    const inner = await it.locator('a, li').filter({ hasText: /^\s*Sort\b/ }).count();
    if (!inner) items.push(it);
  }
  const pick = items[order === 'ascending' ? 0 : 1] || sorts.nth(order === 'ascending' ? 0 : 1);
  await rowsReloaded(page, () => pick.click(), 'POST', '/database/views/');
  await h.closeContexts(page);
});

/**
 * Remove every sort of the view (the bin beside each in the sorts' popover).
 *
 * Example #1: When I remove the sorts of the grid
 * Example #2: And I remove the sorts of the grid
 * Example #3: When we remove the sorts of the grid
 * Example #4: Then I remove the sorts of the grid
 * Example #5: When remove the sorts of the grid
 *
 * Fails with: The page shows no grid.
 * Hint: Open a table first ("When I open the table "Orders" of the database "Webship"").
 */
When(/^(I |we )*remove the sorts of the grid$/, async function (pronounCase) {
  const page = this.page;
  await gridReady(page);
  await h.closeContexts(page);
  await headerLink(page, 'Sort').click();
  const box = await h.needContext(page, 'sorts');
  for (let i = 0; i < 20; i += 1) {
    const bin = box.locator('.sortings__remove, [class*="sortings__remove"]').first();
    if (!(await bin.isVisible().catch(() => false))) break;
    await rowsReloaded(page, () => bin.click(), 'DELETE', '/database/views/sort/');
  }
  await h.closeContexts(page);
});

/**
 * Hide a field from the view (its menu's "Hide field"). It is saved on the view (the scenario's end shows it again).
 *
 * Example #1: When I hide the field "Total"
 * Example #2: And I hide the field "Status"
 * Example #3: When we hide the field "Total"
 * Example #4: Then I hide the field "Status"
 * Example #5: When hide the field "Total"
 *
 * Fails with: The grid has no field "Price"; it has "Customer", "Status", "Total".
 * Hint: A field is named as the grid's head shows it; the primary field cannot be hidden.
 */
When(/^(I |we )*hide the field "([^"]*)"$/, async function (pronounCase, field) {
  const page = this.page;
  this.amMade = true;
  const menu = await fieldMenu(page, field);
  const item = menu.getByText(h.exactly('Hide field')).first();
  if (!(await item.isVisible().catch(() => false))) throw h.failure(page, `The field "${field}" cannot be hidden.`, { hint: 'The primary field cannot be hidden.' });
  await h.doAndAwait(page, () => item.click(), 'PATCH', '/field-options/');
  await h.closeContexts(page);
});

/**
 * Add a row from the foot of the grid, and type a text into its primary field.
 *
 * Example #1: When I add a row named "Webship test order"
 * Example #2: And I add a row named "Webship test row"
 * Example #3: When we add a row named "Webship test customer"
 * Example #4: Then I add a row named "Webship test order 2"
 * Example #5: When add a row named "Webship test order"
 *
 * Fails with: The grid did not take the new row.
 * Hint: Open the table in a grid view; a member without the right to change rows has no "+" at the grid's foot.
 */
When(/^(I |we )*add a row named "([^"]*)"$/, async function (pronounCase, name) {
  const page = this.page;
  await gridReady(page);
  await h.closeContexts(page);
  this.amMade = true;
  const before = (await grid(page)).rows.length;
  const add = page.locator('.grid-view__left .grid-view__add-row').first();
  const response = await h.doAndAwait(page, () => add.click(), 'POST', '/database/rows/table/');
  if (!response || response.status() >= 300) throw h.failure(page, 'The grid did not take the new row.', { hint: 'Open the table in a grid view; a member without the right to change rows has no "+" at the grid\'s foot.' });
  await h.until(async () => (await grid(page)).rows.length > before, h.WAIT.element);
  // The new row's primary cell is selected: typing edits it, Enter saves it.
  await page.keyboard.type(name);
  await h.doAndAwait(page, () => page.keyboard.press('Enter'), 'PATCH', '/database/rows/table/');
  await h.until(async () => (await rowIndex(page, name)) >= 0, h.WAIT.element);
});

/**
 * Change a cell of a text or number field in the grid: select it, type the new value, and press Enter. A field of
 * another kind (a select, a date) is changed in the expanded row.
 *
 * Example #1: When I set the field "Total" of the row with "Webship test order" to "99"
 * Example #2: When I set the field "Customer" of the row with "Webship test order" to "Webship test order renamed"
 * Example #3: And we set the field "Total" of the row with "Webship test order" to "120"
 * Example #4: When I set the field "Webship test notes" of the row with "Webship test order" to "Call first"
 * Example #5: And I set the field "Total" of the row with "Webship test row" to "5"
 *
 * Fails with: The site did not save the field "Total" of the row "Webship test order".
 * Hint: A select or a date field is changed in the expanded row ("When I expand the row with ...").
 */
When(/^(I |we )*set the field "([^"]*)" of the row with "([^"]*)" to "([^"]*)"$/, async function (pronounCase, field, text, value) {
  const page = this.page;
  this.amMade = true;
  const i = await needRow(page, text);
  const c = await cell(page, i, field);
  await c.click();
  await h.until(() => c.evaluate((e) => /selected/.test(e.className)), h.WAIT.element);
  await page.keyboard.press('Enter');
  const editor = c.locator('input, textarea').first();
  if (await h.until(() => editor.isVisible(), 3000)) {
    await editor.fill(value);
  } else {
    await page.keyboard.type(value);
  }
  const response = await h.doAndAwait(page, () => page.keyboard.press('Enter'), 'PATCH', '/database/rows/table/');
  if (!response || response.status() >= 300) throw h.failure(page, `The site did not save the field "${field}" of the row "${text}".`, { hint: 'A select or a date field is changed in the expanded row ("When I expand the row with ...").' });
  await h.settle(page);
});

/**
 * Expand a row (the button beside its number) to see and change all its fields in a dialog.
 *
 * Example #1: When I expand the row with "Beta Foods"
 * Example #2: And I expand the row with "Webship test order"
 * Example #3: When we expand the row with "Gamma Tools"
 * Example #4: Then I expand the row with "Alpha Shop"
 * Example #5: When expand the row with "Webship test order"
 *
 * Fails with: The grid has no row "Zeta Labs"; its rows are "Alpha Shop", "Beta Foods", "Gamma Tools", "Delta Books", "Epsilon Cafe".
 * Hint: A row is named by the text of its primary field (the grid's first column).
 */
When(/^(I |we )*expand the row with "([^"]*)"$/, async function (pronounCase, text) {
  const page = this.page;
  const i = await needRow(page, text);
  const row = leftRow(page, i);
  await row.hover();
  await row.locator('.grid-view__row-more').first().click();
  const open = await h.until(async () => (await h.openModal(page)) && /\/row\/\d+/.test(page.url()), h.WAIT.page);
  if (!open) throw h.failure(page, `The row "${text}" did not open.`, { hint: 'Hover the row and press the button beside its number.' });
  await h.settle(page);
});

/** A field of the expanded row, by its name, or a readable failure that lists its fields. */
async function rowField(page, field) {
  const modal = await h.openModal(page);
  if (!modal) throw h.failure(page, 'No row is expanded.', { hint: 'Expand a row first ("When I expand the row with ...").' });
  const items = modal.locator('.row-modal__field-item');
  const n = await items.count();
  const names = [];
  for (let i = 0; i < n; i += 1) {
    const name = h.fold(await items.nth(i).locator('.control__label').first().innerText().catch(() => ''));
    names.push(name);
    if (h.same(name, field)) return items.nth(i);
  }
  throw h.failure(page, `The expanded row has no field "${field}"; it has ${h.quoted(names.filter(Boolean))}.`, { hint: 'A field is named as the expanded row shows it.' });
}

/**
 * A field of the expanded row shows a value (a text, a number, a select option's name).
 *
 * Example #1: Then the expanded row should show "Paid" in the field "Status"
 * Example #2: Then the expanded row should show "80" in the field "Total"
 * Example #3: And the expanded row should show "Beta Foods" in the field "Customer"
 * Example #4: Then the expanded row should show "Shipped" in the field "Status"
 * Example #5: And the expanded row should show "99" in the field "Total"
 *
 * Fails with: The field "Status" of the expanded row shows "Paid", not "Shipped".
 * Hint: The value is what the dialog shows.
 */
Then(/^the expanded row should show "([^"]*)" in the field "([^"]*)"$/, async function (expected, field) {
  const page = this.page;
  const item = await rowField(page, field);
  const read = async () => {
    const input = item.locator('input:not(.select__search-input), textarea').first();
    if (await input.isVisible().catch(() => false)) return h.fold(await input.inputValue().catch(() => ''));
    return h.fold(await item.locator('.dropdown__selected, .control__elements').first().innerText().catch(() => ''));
  };
  const ok = await h.until(async () => h.same(await read(), expected), h.WAIT.element);
  if (!ok) throw h.failure(page, `The field "${field}" of the expanded row shows "${await read()}", not "${expected}".`, { hint: 'The value is what the dialog shows.' });
});

/**
 * Change a text or number field of the expanded row: type the value, and leave the field (the site saves it then).
 *
 * Example #1: When I fill in the field "Total" of the expanded row with "99"
 * Example #2: When I fill in the field "Customer" of the expanded row with "Webship test order renamed"
 * Example #3: And we fill in the field "Total" of the expanded row with "120"
 * Example #4: When I fill in the field "Webship test notes" of the expanded row with "Call first"
 * Example #5: And I fill in the field "Total" of the expanded row with "5"
 *
 * Fails with: The field "Status" of the expanded row takes no typed value.
 * Hint: Choose a select option instead ("When I choose ... in the field ... of the expanded row").
 */
When(/^(I |we )*fill in the field "([^"]*)" of the expanded row with "([^"]*)"$/, async function (pronounCase, field, value) {
  const page = this.page;
  this.amMade = true;
  const item = await rowField(page, field);
  const input = item.locator('input:not(.select__search-input), textarea').first();
  if (!(await input.isVisible().catch(() => false))) throw h.failure(page, `The field "${field}" of the expanded row takes no typed value.`, { hint: 'Choose a select option instead ("When I choose ... in the field ... of the expanded row").' });
  await input.fill(value);
  await h.doAndAwait(page, () => input.blur(), 'PATCH', '/database/rows/table/');
});

/**
 * Choose an option of a select field of the expanded row.
 *
 * Example #1: When I choose "Paid" in the field "Status" of the expanded row
 * Example #2: When I choose "Shipped" in the field "Status" of the expanded row
 * Example #3: And we choose "New" in the field "Status" of the expanded row
 * Example #4: When I choose "Paid" in the field "Status" of the expanded row
 * Example #5: And I choose "New" in the field "Status" of the expanded row
 *
 * Fails with: The list offers no "Cancelled"; it offers "New", "Paid", "Shipped".
 * Hint: An item is named by the text the list shows.
 */
When(/^(I |we )*choose "([^"]*)" in the field "([^"]*)" of the expanded row$/, async function (pronounCase, option, field) {
  const page = this.page;
  this.amMade = true;
  const item = await rowField(page, field);
  const select = item.locator('.dropdown__selected').first();
  if (!(await select.isVisible().catch(() => false))) throw h.failure(page, `The field "${field}" of the expanded row is not a select.`, { hint: 'Type its value instead ("When I fill in the field ... of the expanded row with ...").' });
  await select.click();
  await h.doAndAwait(page, () => h.chooseInDropdown(page, option), 'PATCH', '/database/rows/table/');
});

/**
 * Close the expanded row (its cross); the page is the grid again.
 *
 * Example #1: When I close the expanded row
 * Example #2: And I close the expanded row
 * Example #3: When we close the expanded row
 * Example #4: Then I close the expanded row
 * Example #5: When close the expanded row
 *
 * Fails with: No row is expanded.
 * Hint: Expand a row first ("When I expand the row with ...").
 */
When(/^(I |we )*close the expanded row$/, async function (pronounCase) {
  const page = this.page;
  const modal = await h.openModal(page);
  if (!modal) throw h.failure(page, 'No row is expanded.', { hint: 'Expand a row first ("When I expand the row with ...").' });
  await modal.locator('.modal__close').first().click();
  await h.until(async () => !(await h.openModal(page)), h.WAIT.element);
  await gridReady(page);
});

/**
 * Delete a row from its menu (a right click on the row, then "Delete row").
 *
 * Example #1: When I delete the row with "Webship test order"
 * Example #2: And I delete the row with "Webship test row"
 * Example #3: When we delete the row with "Webship test order"
 * Example #4: Then I delete the row with "Webship test order renamed"
 * Example #5: When delete the row with "Webship test customer"
 *
 * Fails with: The site did not delete the row "Webship test order".
 * Hint: A member without the right to change rows has no "Delete row".
 */
When(/^(I |we )*delete the row with "([^"]*)"$/, async function (pronounCase, text) {
  const page = this.page;
  this.amMade = true;
  await h.closeContexts(page);
  const i = await needRow(page, text);
  await leftRow(page, i).locator(':scope > .grid-view__column').last().click({ button: 'right' });
  const menu = await h.needContext(page, 'menu of the row');
  const item = menu.getByText(h.exactly('Delete row')).first();
  const response = await h.doAndAwait(page, () => item.click(), 'DELETE', '/database/rows/table/');
  if (!response || response.status() >= 300) throw h.failure(page, `The site did not delete the row "${text}".`, { hint: 'A member without the right to change rows has no "Delete row".' });
  await h.until(async () => (await rowIndex(page, text)) < 0, h.WAIT.element);
});

/**
 * Add a field to the table from the "+" at the end of the grid's head: a name and a kind as the list names it
 * ("Single line text", "Number", "Long text", "Boolean", "Date", ...).
 *
 * Example #1: When I add the field "Webship test notes" of the kind "Single line text"
 * Example #2: When I add the field "Webship test count" of the kind "Number"
 * Example #3: And we add the field "Webship test done" of the kind "Boolean"
 * Example #4: When I add the field "Webship test notes" of the kind "Long text"
 * Example #5: And I add the field "Webship test date" of the kind "Date"
 *
 * Fails with: The site did not add the field "Webship test notes": A field with this name already exists.
 * Hint: A field's name is unique in its table.
 */
When(/^(I |we )*add the field "([^"]*)" of the kind "([^"]*)"$/, async function (pronounCase, name, kind) {
  const page = this.page;
  await gridReady(page);
  await h.closeContexts(page);
  this.amMade = true;
  await page.locator('.grid-view__add-column').first().click();
  const box = await h.needContext(page, 'form of a new field');
  await box.locator('input.form-input__input').first().fill(name);
  await box.locator('.dropdown__selected').first().click();
  await h.chooseInDropdown(page, kind);
  const response = await h.doAndAwait(page, () => box.getByRole('button', { name: h.exactly('Create') }).click(), 'POST', '/database/fields/table/');
  if (!response || response.status() >= 300) {
    const said = h.fold(await box.innerText().catch(() => '')).match(/(already exists|required|not allowed)[^.]*\.?/i);
    throw h.failure(page, `The site did not add the field "${name}"${said ? `: ${said[0]}` : '.'}`, { hint: 'A field\'s name is unique in its table.' });
  }
  await h.until(async () => (await grid(page)).fields.some((f) => h.same(f, name)), h.WAIT.element);
  await h.closeContexts(page);
});

/**
 * Delete a field of the table (its menu's "Delete field").
 *
 * Example #1: When I delete the field "Webship test notes"
 * Example #2: And I delete the field "Webship test count"
 * Example #3: When we delete the field "Webship test done"
 * Example #4: Then I delete the field "Webship test notes"
 * Example #5: When delete the field "Webship test date"
 *
 * Fails with: The field "Customer" cannot be deleted.
 * Hint: The primary field cannot be deleted.
 */
When(/^(I |we )*delete the field "([^"]*)"$/, async function (pronounCase, field) {
  const page = this.page;
  this.amMade = true;
  const menu = await fieldMenu(page, field);
  const item = menu.getByText(h.exactly('Delete field')).first();
  if (!(await item.isVisible().catch(() => false))) throw h.failure(page, `The field "${field}" cannot be deleted.`, { hint: 'The primary field cannot be deleted.' });
  await h.doAndAwait(page, () => item.click(), 'DELETE', '/database/fields/');
  await h.until(async () => !(await grid(page)).fields.some((f) => h.same(f, field)), h.WAIT.element);
  await h.closeContexts(page);
});

/**
 * Create a view of the table, of a kind as the views' menu names it ("Grid", "Gallery" or "Form"), with a name; the
 * page opens it.
 *
 * Example #1: When I create the "Grid" view "Webship test grid"
 * Example #2: When I create the "Form" view "Webship test form"
 * Example #3: And we create the "Gallery" view "Webship test gallery"
 * Example #4: When I create the "Grid" view "Webship test view"
 * Example #5: And I create the "Form" view "Webship test survey"
 *
 * Fails with: The views' menu offers no "Chart" view; it offers "Grid", "Gallery", "Form".
 * Hint: A kind is named as the foot of the views' menu shows it.
 */
When(/^(I |we )*create the "([^"]*)" view "([^"]*)"$/, async function (pronounCase, kind, name) {
  const page = this.page;
  this.amMade = true;
  const menu = await viewsMenu(page);
  const link = menu.locator('.select__footer-create-link').filter({ hasText: h.exactly(kind) }).first();
  if (!(await link.isVisible().catch(() => false))) {
    const kinds = (await menu.locator('.select__footer-create-link').allInnerTexts()).map(h.fold).filter(Boolean);
    throw h.failure(page, `The views' menu offers no "${kind}" view; it offers ${h.quoted(kinds)}.`, { hint: 'A kind is named as the foot of the views\' menu shows it.' });
  }
  await link.click();
  const modal = await h.until(() => h.openModal(page), h.WAIT.element);
  if (!modal) throw h.failure(page, `The form of a new "${kind}" view did not open.`, { hint: 'Open the views\' menu and try it by hand.' });
  await modal.locator('input.form-input__input').first().fill(name);
  const response = await h.doAndAwait(page, () => modal.locator('button').filter({ hasText: /^\s*(Add|Create)\b/i }).last().click(), 'POST', '/database/views/table/');
  if (!response || response.status() >= 300) throw h.failure(page, `The site did not create the view "${name}".`, { hint: 'Read the form\'s message.' });
  await h.until(async () => h.same(await currentView(page), name), h.WAIT.page);
  await h.settle(page);
});

/**
 * The table's views (its views' menu) include a view of this name, or do not.
 *
 * Example #1: Then the views should include "Grid"
 * Example #2: Then the views should include "Webship test form"
 * Example #3: And the views should not include "Webship test form"
 * Example #4: Then the views should not include "Webship test grid"
 * Example #5: And the views should include "Webship test grid"
 *
 * Fails with: The views do not include "Kanban"; they are "Grid".
 * Hint: A view is named as the views' menu shows it.
 */
Then(/^the views should( not)* include "([^"]*)"$/, async function (not, name) {
  const page = this.page;
  const menu = await viewsMenu(page);
  let names = [];
  const ok = await h.until(async () => { names = await viewNames(menu); return names.some((n) => h.same(n, name)) !== Boolean(not); }, not ? 3000 : h.WAIT.element);
  await h.closeContexts(page);
  if (!ok) throw h.failure(page, `The views ${not ? 'include' : 'do not include'} "${name}"; they are ${h.quoted(names)}.`, { hint: 'A view is named as the views\' menu shows it.' });
});

/**
 * The page shows a view of this name (the first link of its header).
 *
 * Example #1: Then I should be on the view "Grid"
 * Example #2: Then I should be on the view "Webship test form"
 * Example #3: And we should be on the view "Webship test grid"
 * Example #4: Then I should be on the view "Grid"
 * Example #5: And I should be on the view "Webship test gallery"
 *
 * Fails with: The page shows the view "Grid", not "Webship test form".
 * Hint: Switch to the view first ("When I switch to the view ...").
 */
Then(/^(I |we )*should be on the view "([^"]*)"$/, async function (pronounCase, name) {
  const page = this.page;
  const ok = await h.until(async () => h.same(await currentView(page), name), h.WAIT.element);
  if (!ok) throw h.failure(page, `The page shows the view "${await currentView(page)}", not "${name}".`, { hint: 'Switch to the view first ("When I switch to the view ...").' });
});

/**
 * Switch to another view of the table, from the views' menu.
 *
 * Example #1: When I switch to the view "Grid"
 * Example #2: When I switch to the view "Webship test form"
 * Example #3: And we switch to the view "Webship test grid"
 * Example #4: When I switch to the view "Grid"
 * Example #5: And I switch to the view "Webship test gallery"
 *
 * Fails with: The views do not include "Kanban"; they are "Grid".
 * Hint: A view is named as the views' menu shows it.
 */
When(/^(I |we )*switch to the view "([^"]*)"$/, async function (pronounCase, name) {
  const page = this.page;
  const menu = await viewsMenu(page);
  const item = menu.locator('.select__items .select__item').filter({ has: page.locator('.select__item-name', { hasText: h.exactly(name) }) }).first();
  if (!(await h.until(() => item.isVisible(), h.WAIT.element))) {
    const names = await viewNames(menu);
    await h.closeContexts(page);
    throw h.failure(page, `The views do not include "${name}"; they are ${h.quoted(names)}.`, { hint: 'A view is named as the views\' menu shows it.' });
  }
  await item.locator('.select__item-name').first().click();
  await h.until(async () => h.same(await currentView(page), name), h.WAIT.page);
  await h.closeContexts(page);
  await h.settle(page);
});

/**
 * Delete a view of the table (its menu in the views' menu, then "Delete view").
 *
 * Example #1: When I delete the view "Webship test form"
 * Example #2: And I delete the view "Webship test grid"
 * Example #3: When we delete the view "Webship test gallery"
 * Example #4: Then I delete the view "Webship test view"
 * Example #5: When delete the view "Webship test survey"
 *
 * Fails with: The views do not include "Webship test kanban"; they are "Grid".
 * Hint: A view is named as the views' menu shows it.
 */
When(/^(I |we )*delete the view "([^"]*)"$/, async function (pronounCase, name) {
  const page = this.page;
  this.amMade = true;
  const menu = await viewsMenu(page);
  const item = menu.locator('.select__items .select__item').filter({ has: page.locator('.select__item-name', { hasText: h.exactly(name) }) }).first();
  if (!(await h.until(() => item.isVisible(), h.WAIT.element))) {
    const names = await viewNames(menu);
    await h.closeContexts(page);
    throw h.failure(page, `The views do not include "${name}"; they are ${h.quoted(names)}.`, { hint: 'A view is named as the views\' menu shows it.' });
  }
  await item.hover();
  await item.locator('.select__item-options').first().click();
  const options = await h.until(async () => {
    const all = page.locator('.context');
    for (let i = (await all.count()) - 1; i >= 0; i -= 1) {
      const c = all.nth(i);
      if (await c.getByText(h.exactly('Delete view')).first().isVisible().catch(() => false)) return c;
    }
    return null;
  }, h.WAIT.element);
  if (!options) throw h.failure(page, `The view "${name}" has no "Delete view".`, { hint: 'The last view of a table cannot be deleted.' });
  await h.doAndAwait(page, () => options.getByText(h.exactly('Delete view')).first().click(), 'DELETE', '/database/views/');
  await h.closeContexts(page);
  await h.settle(page);
});
