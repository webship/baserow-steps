'use strict';

// Session step definitions: logging in with the users registry, the sign-in form and its refusals, the sign-up form's
// refusals (a suite never completes a sign-up), signing out, and who the session is.
//
// The other step files: baserow-workspaces.steps.js (the workspaces, their members and the admin pages) and
// baserow-tables.steps.js (a table's grid, its rows, fields and views).

const { Given, When, Then } = require('@cucumber/cucumber');
const { readUntil, waitBudget } = require('webship-js/tests/step-definitions/webship');
const h = require('./baserow-helpers');

/**
 * Log in with an account of the users registry in cucumber.js (`worldParameters.users`), by its handle, and make sure
 * the session is that account's. The first time in a run the account goes through the sign-in form; after that its
 * session is put back.
 *
 * Example #1: Given I am a logged in user with the "administrator" user
 * Example #2: Given I am a logged in user with the "member" user
 * Example #3: Given we are a logged in user with the "non_member" user
 * Example #4: And I am a logged in user with the "member" user
 * Example #5: When I am a logged in user with the "administrator" user
 *
 * Fails with: The "member" user could not log in: Incorrect credentials The provided e-mail address or password is incorrect.
 * Hint: Check its email address and password in worldParameters.users; the build of the site makes the account "member@example.com".
 */
Given(/^(I am|we are) a logged in user with the "([^"]*)" user$/, async function (pronounCase, handle) {
  await h.signInAs(this, handle);
});

/**
 * Log in through the sign-in form with the email address and the password of an account of the users registry, and
 * assert nothing: the step to use when the scenario is about the sign-in itself.
 *
 * Example #1: When I log in with the "member" user
 * Example #2: When I log in with the "administrator" user
 * Example #3: When we log in with the "non_member" user
 * Example #4: And I log in with the "member" user
 * Example #5: When log in with the "administrator" user
 *
 */
When(/^(I |we )*log in with the "([^"]*)" user$/, async function (pronounCase, handle) {
  const user = h.resolveUser(this, handle);
  await h.dropSession(this);
  await h.submitLogin(this, user.email, user.password);
});

/**
 * Fill in the sign-in form with an email address and a password as typed in the step, and send it. It asserts nothing.
 * An empty value leaves the field empty.
 *
 * Example #1: When I log in as "nobody@example.com" with the password "not-the-right-one"
 * Example #2: When I log in as "member@example.com" with the password "whatever1"
 * Example #3: When we log in as "member@example.com" with the password "wrong-password"
 * Example #4: And I log in as "" with the password ""
 * Example #5: When log in as "not-an-address" with the password "nope12345"
 *
 */
When(/^(I |we )*log in as "([^"]*)" with the password "([^"]*)"$/, async function (pronounCase, email, password) {
  if (password && !this.amSecrets.includes(password)) this.amSecrets.push(password);
  await h.dropSession(this);
  await h.submitLogin(this, email, password);
});

/**
 * Forget the browser's session on the site: a visitor.
 *
 * Example #1: Given I am not logged in
 * Example #2: Given we are not logged in
 * Example #3: And I am not logged in
 * Example #4: When I am not logged in
 * Example #5: Given I am not logged in
 *
 */
Given(/^(I am|we are) not logged in$/, async function (pronounCase) {
  await h.dropSession(this);
});

/**
 * The sign-in form or the sign-up form refused what it was sent, and says so: in its alert, or under a field.
 *
 * Example #1: Then the login should be refused with "The provided e-mail address or password is incorrect."
 * Example #2: Then the login should be refused with "Incorrect credentials"
 * Example #3: And the login should be refused with "Please enter a valid e-mail address."
 * Example #4: Then the sign-up should be refused with "A user with the provided e-mail address already exists."
 * Example #5: And the sign-up should be refused with "A minimum of 8 characters is required here."
 *
 * Fails with: The login was not refused with "Your account is locked"; the form says "Incorrect credentials The provided e-mail address or password is incorrect.".
 * Hint: The message is the form's own; open /login and send a wrong password to read it.
 */
Then(/^the (login|sign-up) should be refused with "([^"]*)"$/, async function (form, expected) {
  const said = await h.until(async () => {
    const s = await h.refusal(this.page);
    return h.holds(s, expected) ? s : '';
  }, h.WAIT.element) || await h.refusal(this.page);
  if (!h.holds(said, expected)) {
    throw h.failure(this.page, `The ${form} was not refused with "${expected}"; ${said ? `the form says "${said}"` : 'the form shows no refusal'}.`, { hint: `The message is the form's own; open ${form === 'login' ? '/login and send a wrong password' : '/signup and use a taken email address'} to read it.` });
  }
});

/**
 * The page shows the sign-in form (its email address and password fields), or does not.
 *
 * Example #1: Then I should see the sign-in form
 * Example #2: And I should see the sign-in form
 * Example #3: Then I should not see the sign-in form
 * Example #4: And we should not see the sign-in form
 * Example #5: Then we should see the sign-in form
 *
 * Fails with: The page shows the sign-in form.
 * Hint: The session may have ended; log in first.
 */
Then(/^(I |we )*should( not)* see the sign-in form$/, async function (pronounCase, not) {
  const form = h.loginForm(this.page);
  const shown = await h.until(async () => {
    const visible = await form.email.isVisible().catch(() => false);
    return (visible === !not) ? 'yes' : '';
  }, h.WAIT.element);
  if (!shown) {
    throw h.failure(this.page, not ? 'The page shows the sign-in form.' : 'The page shows no sign-in form.', { hint: not ? 'The session may have ended; log in first.' : 'Open /login in a browser; a signed-in browser is taken to its workspaces instead.' });
  }
});

/**
 * The site knows the browser's session as an account of the users registry (by its email address), and the sidebar
 * shows the account's name at its foot.
 *
 * Example #1: Then I should be logged in as "member"
 * Example #2: Then I should be logged in as "administrator"
 * Example #3: And we should be logged in as "non_member"
 * Example #4: Then I should be logged in as "member"
 * Example #5: And I should be logged in as "administrator"
 *
 * Fails with: The session is not the "member" user's: the site knows it as "administrator@example.com".
 * Hint: Log in with the "member" user first.
 */
Then(/^(I |we )*should be logged in as "([^"]*)"$/, async function (pronounCase, handle) {
  const user = h.resolveUser(this, handle);
  const me = await readUntil(this, () => h.currentUser(this), Boolean, waitBudget(this));
  if (!me) throw h.failure(this.page, `The browser has no session: it is not logged in as "${handle}".`, { hint: `Log in with the "${handle}" user first.` });
  if (!h.same(me.email, user.email)) throw h.failure(this.page, `The session is not the "${handle}" user's: the site knows it as "${me.email}".`, { hint: `Log in with the "${handle}" user first.` });
  // The sidebar is on the site's own pages: its dashboard is opened when the browser shows none (a session put back
  // opens no page) or shows the sign-in or the sign-up form.
  if (!this.page.url().startsWith(h.base(this)) || /\/login|\/signup/.test(this.page.url())) await h.go(this.page, h.url(this, '/dashboard'));
  await h.layoutReady(this.page);
  const foot = h.fold(await this.page.locator('.sidebar__foot').first().innerText().catch(() => ''));
  if (!h.holds(foot, user.username)) throw h.failure(this.page, `The sidebar names "${foot}", not "${user.username}".`, { hint: 'The name at the foot of the sidebar is the account\'s own name.' });
});

/**
 * The browser has no session the site accepts: a visitor.
 *
 * Example #1: Then I should not be logged in
 * Example #2: And I should not be logged in
 * Example #3: Then we should not be logged in
 * Example #4: And we should not be logged in
 * Example #5: Then I should not be logged in
 *
 * Fails with: The browser is logged in as "member@example.com".
 * Hint: Sign out first ("When I sign out").
 */
Then(/^(I |we )*should not be logged in$/, async function (pronounCase) {
  const me = await h.currentUser(this);
  if (me) throw h.failure(this.page, `The browser is logged in as "${me.email}".`, { hint: 'Sign out first ("When I sign out").' });
});

/**
 * Sign out through the account's menu at the foot of the sidebar ("Log out"); the site takes the browser to its
 * sign-in form.
 *
 * Example #1: When I sign out
 * Example #2: And I sign out
 * Example #3: When we sign out
 * Example #4: Then I sign out
 * Example #5: When sign out
 *
 * Fails with: The account's menu has no "Log out".
 * Hint: Log in first; the menu opens from the account's name at the foot of the sidebar.
 */
When(/^(I |we )*sign out$/, async function (pronounCase) {
  const page = this.page;
  if (!page.url().startsWith(h.base(this)) || /\/login|\/signup/.test(page.url())) await h.go(page, h.url(this, '/dashboard'));
  await h.layoutReady(page);
  await page.locator('.sidebar__foot').first().locator('a, .sidebar__user, [class*="sidebar__foot-"]').first().click();
  const menu = await h.needContext(page, 'account\'s menu');
  const item = menu.getByText(h.exactly('Log out')).first();
  if (!(await item.isVisible().catch(() => false))) throw h.failure(page, 'The account\'s menu has no "Log out".', { hint: 'Log in first; the menu opens from the account\'s name at the foot of the sidebar.' });
  await item.click();
  await h.until(() => /\/login/.test(page.url()), h.WAIT.page);
  await h.settle(page);
  this.amSignedIn = '';
});

/**
 * Open the sign-up form (/signup), as a visitor.
 *
 * Example #1: When I go to the sign-up form
 * Example #2: And I go to the sign-up form
 * Example #3: When we go to the sign-up form
 * Example #4: Given I go to the sign-up form
 * Example #5: When go to the sign-up form
 *
 * Fails with: The site shows no sign-up form.
 * Hint: The instance's settings may close the sign-up; an admin turns it on in the admin settings.
 */
When(/^(I |we )*go to the sign-up form$/, async function (pronounCase) {
  await h.dropSession(this);
  await h.go(this.page, h.url(this, '/signup'));
  const shown = await h.until(() => this.page.getByRole('button', { name: h.exactly('Get started') }).isVisible(), h.WAIT.page);
  if (!shown) throw h.failure(this.page, 'The site shows no sign-up form.', { hint: 'The instance\'s settings may close the sign-up; an admin turns it on in the admin settings.' });
});

/**
 * Fill in the sign-up form with an email address, a name and a password, and send it. It asserts nothing; a suite
 * uses it for the form's refusals only (a taken email address, a short password, an empty field), never to make an
 * account.
 *
 * Example #1: When I sign up as "member@example.com" named "Someone" with the password "dD.123123ddd-other"
 * Example #2: When I sign up as "" named "" with the password ""
 * Example #3: When we sign up as "not-an-address" named "Someone" with the password "long-enough-1"
 * Example #4: And I sign up as "administrator@example.com" named "A" with the password "short"
 * Example #5: When sign up as "member@example.com" named "Someone" with the password "another-one-1"
 *
 * Fails with: The site shows no sign-up form.
 * Hint: Go to the sign-up form first ("When I go to the sign-up form").
 */
When(/^(I |we )*sign up as "([^"]*)" named "([^"]*)" with the password "([^"]*)"$/, async function (pronounCase, email, name, password) {
  const page = this.page;
  const button = page.getByRole('button', { name: h.exactly('Get started') });
  if (!(await button.isVisible().catch(() => false))) throw h.failure(page, 'The site shows no sign-up form.', { hint: 'Go to the sign-up form first ("When I go to the sign-up form").' });
  if (password && !this.amSecrets.includes(password)) this.amSecrets.push(password);
  const form = page.locator('form').filter({ has: button }).first();
  const inputs = form.locator('input:not([type="checkbox"])');
  await inputs.nth(0).fill(email);
  await inputs.nth(1).fill(name);
  await form.locator('input[type="password"]').first().fill(password);
  await form.locator('input[type="password"]').first().blur();
  const response = await h.doAndAwait(page, () => button.click(), 'POST', /\/api\/user\/$/, 4000);
  if (response && response.status() < 300) {
    throw h.friendly({ message: `The sign-up form made the account "${email}": a suite never completes a sign-up.`, hint: 'Use a taken email address, a short password or an empty field: the step is for the form\'s refusals. Delete the account in the admin users page.' });
  }
  await h.until(async () => Boolean(await h.refusal(page)), h.WAIT.element);
});
