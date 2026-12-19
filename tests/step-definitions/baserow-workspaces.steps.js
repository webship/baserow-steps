'use strict';

// Workspace step definitions: the list of the account's workspaces with its role in each and the databases they hold,
// the members of a workspace, and the instance's admin pages (staff accounts only) with their refusals.
//
// The other step files: baserow-session.steps.js (signing in and out) and baserow-tables.steps.js (a table's grid).

const { When, Then } = require('@cucumber/cucumber');
const h = require('./baserow-helpers');

// The admin pages of the open-source edition, by the name the admin menu shows, and their addresses.
const ADMIN_PAGES = {
  dashboard: '/admin/dashboard',
  settings: '/admin/settings',
  health: '/admin/health',
  users: '/admin/users',
  workspaces: '/admin/workspaces',
};

/** Open the list of the account's workspaces and wait for its boxes (or its empty state). */
async function goWorkspaces(world) {
  const page = world.page;
  await h.go(page, h.url(world, '/all-workspaces'));
  await h.layoutReady(page);
  await h.until(async () => (await page.locator('.workspace-box').count()) > 0 || /Create workspace/.test(await page.locator('body').innerText()), h.WAIT.page);
}

/** The names of the workspaces the list shows. */
async function workspaceNames(page) {
  return (await page.locator('.workspace-box .workspace-box__name').allInnerTexts().catch(() => [])).map(h.fold).filter(Boolean);
}

/** The box of a workspace in the list, by its name, or a readable failure that lists the workspaces. */
async function workspaceBox(world, name) {
  const page = world.page;
  if (!/\/all-workspaces/.test(page.url())) await goWorkspaces(world);
  const box = page.locator('.workspace-box').filter({ has: page.locator('.workspace-box__name', { hasText: h.exactly(name) }) }).first();
  if (!(await h.until(() => box.isVisible(), h.WAIT.element))) {
    throw h.failure(page, `The workspaces have no "${name}"; they are ${h.quoted(await workspaceNames(page))}.`, { hint: 'An account sees the workspaces it is a member of; the build of the site makes "Webship".' });
  }
  return box;
}

/**
 * Open the list of the workspaces the signed-in account is a member of.
 *
 * Example #1: When I go to the workspaces
 * Example #2: And I go to the workspaces
 * Example #3: When we go to the workspaces
 * Example #4: Given I go to the workspaces
 * Example #5: When go to the workspaces
 *
 * Fails with: The site asks to sign in instead of showing its pages.
 * Hint: Log in first ("Given I am a logged in user with the "member" user").
 */
When(/^(I |we )*go to the workspaces$/, async function (pronounCase) {
  await goWorkspaces(this);
});

/**
 * The list of the account's workspaces has a workspace of this name, or has none.
 *
 * Example #1: Then the workspaces should include "Webship"
 * Example #2: Then the workspaces should not include "Webship"
 * Example #3: And the workspaces should include "Marketing"
 * Example #4: Then the workspaces should not include "Webship test workspace"
 * Example #5: And the workspaces should include "Webship"
 *
 * Fails with: The workspaces do not include "Invoices"; they are "Webship".
 * Hint: An account sees the workspaces it is a member of.
 */
Then(/^the workspaces should( not)* include "([^"]*)"$/, async function (not, name) {
  const page = this.page;
  if (!/\/all-workspaces/.test(page.url())) await goWorkspaces(this);
  const names = await workspaceNames(page);
  const has = names.some((n) => h.same(n, name));
  if (Boolean(not) === has) {
    throw h.failure(page, `The workspaces ${not ? 'include' : 'do not include'} "${name}"; they are ${h.quoted(names)}.`, { hint: 'An account sees the workspaces it is a member of.' });
  }
});

/**
 * The account's role in a workspace, as the workspace's box shows it ("Admin" or "Member").
 *
 * Example #1: Then my role in the workspace "Webship" should be "Member"
 * Example #2: Then my role in the workspace "Webship" should be "Admin"
 * Example #3: And our role in the workspace "Webship" should be "Member"
 * Example #4: Then my role in the workspace "Marketing" should be "Admin"
 * Example #5: And my role in the workspace "Webship" should be "Admin"
 *
 * Fails with: The role in the workspace "Webship" is "Member", not "Admin".
 * Hint: An admin of the workspace changes a member's role on its members page.
 */
Then(/^(my|our) role in the workspace "([^"]*)" should be "([^"]*)"$/, async function (pronounCase, name, role) {
  const box = await workspaceBox(this, name);
  const shown = h.fold(await box.locator('.workspace-box__role').first().innerText().catch(() => ''));
  if (!h.same(shown, role)) throw h.failure(this.page, `The role in the workspace "${name}" is "${shown}", not "${role}".`, { hint: 'An admin of the workspace changes a member\'s role on its members page.' });
});

/**
 * A workspace of the list holds a database (or an application) of this name, or holds none.
 *
 * Example #1: Then the workspace "Webship" should list the database "Webship"
 * Example #2: Then the workspace "Webship" should not list the database "Webship test database"
 * Example #3: And the workspace "Webship" should list the database "Webship"
 * Example #4: Then the workspace "Marketing" should list the database "Campaigns"
 * Example #5: And the workspace "Webship" should not list the database "Invoices"
 *
 * Fails with: The workspace "Webship" lists no database "Invoices"; it lists "Webship".
 * Hint: A database is named as the workspace's box shows it.
 */
Then(/^the workspace "([^"]*)" should( not)* list the database "([^"]*)"$/, async function (name, not, database) {
  const box = await workspaceBox(this, name);
  const items = (await box.locator('.item-card__name').allInnerTexts().catch(() => [])).map(h.fold).filter(Boolean);
  const has = items.some((n) => h.same(n, database));
  if (Boolean(not) === has) {
    throw h.failure(this.page, `The workspace "${name}" ${has ? 'lists the' : 'lists no'} database "${database}"; it lists ${h.quoted(items)}.`, { hint: 'A database is named as the workspace\'s box shows it.' });
  }
});

/** Open the members page of a workspace from its box, and tell whether the members list showed. */
async function openMembers(world, name) {
  const page = world.page;
  const box = await workspaceBox(world, name);
  await box.locator('.workspace-box__action').filter({ hasText: h.exactly('Members') }).first().click();
  await h.until(() => /\/settings\//.test(page.url()), h.WAIT.page);
  await h.settle(page);
  return h.until(async () => /\/settings\/members/.test(page.url()) && (await page.getByText(/members in /i).first().isVisible().catch(() => false)), h.WAIT.element);
}

/**
 * Open the members page of a workspace (its "Members" button in the list of workspaces): the page of the workspace's
 * admins.
 *
 * Example #1: When I go to the members of the workspace "Webship"
 * Example #2: And I go to the members of the workspace "Webship"
 * Example #3: When we go to the members of the workspace "Marketing"
 * Example #4: Given I go to the members of the workspace "Webship"
 * Example #5: When go to the members of the workspace "Webship"
 *
 * Fails with: The members of the workspace "Webship" did not open; the site shows /workspace/3/settings/identities.
 * Hint: Only an admin of the workspace sees its members.
 */
When(/^(I |we )*go to the members of the workspace "([^"]*)"$/, async function (pronounCase, name) {
  if (!(await openMembers(this, name))) {
    throw h.failure(this.page, `The members of the workspace "${name}" did not open; the site shows ${new URL(this.page.url()).pathname}.`, { hint: 'Only an admin of the workspace sees its members.' });
  }
});

/**
 * The members page of a workspace does not open for the signed-in account (a member, not an admin of it): the site
 * shows another settings page instead.
 *
 * Example #1: Then I should not be able to see the members of the workspace "Webship"
 * Example #2: And I should not be able to see the members of the workspace "Webship"
 * Example #3: Then we should not be able to see the members of the workspace "Marketing"
 * Example #4: Then I should not be able to see the members of the workspace "Webship"
 * Example #5: And we should not be able to see the members of the workspace "Webship"
 *
 * Fails with: The members of the workspace "Webship" opened for the account.
 * Hint: An admin of the workspace sees its members; log in with a member.
 */
Then(/^(I |we )*should not be able to see the members of the workspace "([^"]*)"$/, async function (pronounCase, name) {
  if (await openMembers(this, name)) {
    throw h.failure(this.page, `The members of the workspace "${name}" opened for the account.`, { hint: 'An admin of the workspace sees its members; log in with a member.' });
  }
});

/** The rows of the members page: [{ name, email, role }]. */
async function members(page) {
  await h.until(async () => (await page.getByText(/members in /i).first().isVisible().catch(() => false)), h.WAIT.page);
  const text = await page.locator('.layout__col-2, main').first().innerText().catch(() => '');
  return text.split('\n').map(h.fold).filter((l) => /@/.test(l));
}

/**
 * The members page lists a member by email address, or does not; with a role, the member's role is that one.
 *
 * Example #1: Then the members should include "member@example.com"
 * Example #2: Then the members should include "member@example.com" with the role "Member"
 * Example #3: And the members should include "administrator@example.com" with the role "Admin"
 * Example #4: Then the members should not include "non_member@example.com"
 * Example #5: And the members should not include "nobody@example.com"
 *
 * Fails with: The members do not include "non_member@example.com"; they are "administrator@example.com", "member@example.com".
 * Hint: Go to the members of the workspace first; a member is named by the email address the page shows.
 */
Then(/^the members should( not)* include "([^"]*)"(?: with the role "([^"]*)")?$/, async function (not, email, role) {
  const page = this.page;
  const emails = await members(page);
  const has = emails.some((e) => h.same(e, email));
  if (Boolean(not) === has) {
    throw h.failure(page, `The members ${has ? 'include' : 'do not include'} "${email}"; they are ${h.quoted(emails)}.`, { hint: 'Go to the members of the workspace first; a member is named by the email address the page shows.' });
  }
  if (!not && role) {
    const line = await page.locator('.layout__col-2, main').first().locator(':scope *').filter({ hasText: h.exactly(email) }).last()
      .evaluate((cell, wanted) => {
        let row = cell;
        for (let i = 0; i < 8 && row; i += 1) {
          row = row.parentElement;
          if (row && row.innerText && row.innerText.includes(wanted) && /\n/.test(row.innerText) && row.innerText.split('@').length === 2) return row.innerText;
        }
        return '';
      }, email).catch(() => '');
    if (!new RegExp(`(^|\\s)${role.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`, 'i').test(h.fold(line))) {
      throw h.failure(page, `The member "${email}" does not have the role "${role}": the row reads "${h.fold(line)}".`, { hint: 'The role is the one the members page shows ("Admin" or "Member").' });
    }
  }
});

/** The admin page of a name, or a friendly error that lists the names. */
function adminPath(name) {
  const path = ADMIN_PAGES[h.fold(name).toLowerCase()];
  if (!path) throw h.friendly({ message: `There is no admin page "${name}".`, hint: `The admin pages are ${h.quoted(Object.keys(ADMIN_PAGES).map((k) => k[0].toUpperCase() + k.slice(1)))}.` });
  return path;
}

/** Open an admin page and tell whether the site refused it ("Forbidden"). */
async function openAdmin(world, name) {
  const page = world.page;
  await h.go(page, h.url(world, adminPath(name)));
  return h.until(async () => {
    const text = await page.locator('body').innerText().catch(() => '');
    if (/Forbidden|Something went wrong/i.test(text)) return 'refused';
    if (await page.locator('.admin-settings, .layout__col-2').first().isVisible().catch(() => false) && /Admin settings/i.test(text)) return 'open';
    return '';
  }, h.WAIT.page);
}

/**
 * Open a page of the instance's admin settings (staff accounts only): "Dashboard", "Settings", "Health", "Users" or
 * "Workspaces".
 *
 * Example #1: When I go to the admin page "Users"
 * Example #2: When I go to the admin page "Workspaces"
 * Example #3: And we go to the admin page "Settings"
 * Example #4: When I go to the admin page "Health"
 * Example #5: Given I go to the admin page "Dashboard"
 *
 * Fails with: The admin page "Users" did not open: the site refused it.
 * Hint: Only a staff account opens the admin pages; log in with the "administrator" user.
 */
When(/^(I |we )*go to the admin page "([^"]*)"$/, async function (pronounCase, name) {
  const state = await openAdmin(this, name);
  if (state !== 'open') throw h.failure(this.page, `The admin page "${name}" did not open${state === 'refused' ? ': the site refused it' : ''}.`, { hint: 'Only a staff account opens the admin pages; log in with the "administrator" user.' });
});

/**
 * An admin page does not open for the signed-in account: the site answers "Forbidden".
 *
 * Example #1: Then I should not be able to open the admin page "Users"
 * Example #2: And I should not be able to open the admin page "Settings"
 * Example #3: Then we should not be able to open the admin page "Workspaces"
 * Example #4: Then I should not be able to open the admin page "Dashboard"
 * Example #5: And I should not be able to open the admin page "Health"
 *
 * Fails with: The admin page "Users" opened for the account.
 * Hint: A staff account opens the admin pages; log in with another account.
 */
Then(/^(I |we )*should not be able to open the admin page "([^"]*)"$/, async function (pronounCase, name) {
  const state = await openAdmin(this, name);
  if (state !== 'refused') throw h.failure(this.page, `The admin page "${name}" ${state === 'open' ? 'opened for the account' : 'neither opened nor was refused'}.`, { hint: 'A staff account opens the admin pages; log in with another account.' });
});

/**
 * The open admin page shows a text: a user's email address on "Users", a workspace's name on "Workspaces", the
 * version on "Settings".
 *
 * Example #1: Then the admin page should show "member@example.com"
 * Example #2: Then the admin page should show "Webship"
 * Example #3: And the admin page should not show "nobody@example.com"
 * Example #4: Then the admin page should show "Total users"
 * Example #5: And the admin page should not show "Webship test workspace"
 *
 * Fails with: The admin page does not show "nobody@example.com".
 * Hint: Go to the admin page first ("When I go to the admin page "Users"").
 */
Then(/^the admin page should( not)* show "([^"]*)"$/, async function (not, text) {
  const page = this.page;
  const read = async () => h.fold(await page.locator('.layout__col-2, main').first().innerText().catch(() => ''));
  const ok = await h.until(async () => (h.holds(await read(), text) !== Boolean(not)), not ? 2000 : h.WAIT.element);
  if (!ok) throw h.failure(page, `The admin page ${not ? 'shows' : 'does not show'} "${text}".`, { hint: 'Go to the admin page first ("When I go to the admin page "Users"").' });
});
