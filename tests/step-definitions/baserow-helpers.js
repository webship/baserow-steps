'use strict';

// Shared helpers for the step files of this pack.
//
// Not a step file: it registers no step definitions, only two hooks. Before a scenario it sets up what the steps note;
// after it, it puts the site back as the scenario found it: the rows, fields and views named "Webship test ...", the
// filters, sorts and hidden fields set on the views of the table, and the trash of the workspace. It holds what the
// steps share, and what a project can require for steps of its own: the settings (worldParameters), the users registry,
// logging in with a session kept per account, the waits on the site's own signals, its API (for the clean-up and for
// reading only), and the masking of every secret.
//
// The site is a single-page application. It keeps the session in a cookie (a refresh token, with the session's id
// beside it) and talks to its API (/api/...) with an access token it gets from that cookie. Each time it gets one, the
// site gives a new refresh token and revokes the one it was given: a revoked token works for 30 seconds more, and used
// after that it signs the whole session off. So the pack only ever puts back the newest token. A table's grid draws its
// rows in two halves (the primary field on the left, the other fields on the right); a filter, a sort or a hidden
// field is saved on the view at once. A step waits for the page's load, for the requests it sends to come back, and for
// the grid's own rows, never on the clock. The site keeps a live connection (a websocket) open, so "no more requests"
// never comes: no step waits for it.

const { Before, After } = require('@cucumber/cucumber');
const webship = require('webship-js/tests/step-definitions/webship');

// The scenario that runs now: a failure's whole text is masked.
let current = null;

// The budgets of the waits (milliseconds): each is a ceiling, not a pause.
// The step timeout is webship-js's (45 s): a step's waits stay well within it.
const WAIT = { element: 10000, request: 20000, page: 30000 };

// What a scenario names the things it makes: they are removed at its end.
const PREFIX = 'Webship test';

// The cookies of a session.
const SESSION_COOKIES = ['jwt_token', 'user_session'];

// The sessions of the accounts, by handle, for the run: an account goes through the sign-in form once, and its session
// is put back after that (while the site still accepts it). What is kept is the newest session of the account: the
// one the browser holds after the pack asked the site who it is, and the one it ends a scenario with (the site's pages
// get a new refresh token on each load).
const sessions = new Map();

// The site's API, signed in as the manager, through a request client of its own.
let apiClient = null;
let apiToken = '';

/** webship-js's failure, its whole message masked. */
function failure(page, message, options) {
  const e = webship.failure(page, message, options);
  if (current && e && e.message) e.message = hide(current, e.message);
  if (current && e && e.stack) e.stack = hide(current, e.stack);
  return e;
}

/** webship-js's friendly error (a mistake in the feature or the configuration), its whole message masked. */
function friendly(options) {
  const e = webship.friendly(options);
  if (current && e && e.message) e.message = hide(current, e.message);
  if (current && e && e.stack) e.stack = hide(current, e.stack);
  return e;
}

/** Every secret taken out of a text: the passwords of the registry and of the steps. */
function hide(world, text) {
  let out = String(text === undefined || text === null ? '' : text);
  for (const s of (world && world.amSecrets) || []) if (s && s.length >= 6) out = out.split(s).join('…');
  return out;
}

/** The site's address, the launch URL of cucumber.js, without a trailing slash. */
function base(world) {
  const address = (world.parameters && world.parameters.launchUrl) || '';
  if (!address) throw friendly({ message: 'No launch URL is set, so the site has no address.', hint: 'Set worldParameters.launchUrl in cucumber.js, or LAUNCH_URL in the environment.' });
  return String(address).replace(/\/+$/, '');
}

/** An address of the site: a path (with a leading slash) on the launch URL. */
function url(world, path) {
  return `${base(world)}${path && path.startsWith('/') ? path : `/${path || ''}`}`;
}

/**
 * The settings of the pack in worldParameters: `manager`, the handle of the users registry whose account removes what
 * a scenario made ("administrator" by default; an admin of the workspaces the suite works in).
 */
function settings(world) {
  const p = world.parameters || {};
  return { manager: p.manager || 'administrator' };
}

/**
 * An account of the users registry (worldParameters.users) by its handle; its password is noted as a secret. An
 * account has `email` (it signs in with it), `username` (the name the site shows) and `password`.
 */
function resolveUser(world, handle) {
  const users = (world.parameters && world.parameters.users) || {};
  const user = users[handle];
  if (!user) {
    throw friendly({ message: `The users registry has no account "${handle}".`, hint: `Add it to worldParameters.users in cucumber.js; it has ${Object.keys(users).map((u) => `"${u}"`).join(', ') || 'none'}.` });
  }
  if (!user.email || !user.password) throw friendly({ message: `The account "${handle}" of the users registry has no email address or password.`, hint: 'Give it both in worldParameters.users: an account signs in with its email address.' });
  if (!world.amSecrets.includes(user.password)) world.amSecrets.push(user.password);
  return { username: user.username || handle, email: user.email, password: user.password };
}

/** Wait until fn() gives a truthy value (polled every 100 ms within the budget); returns the last value. */
async function until(fn, budget = WAIT.element) {
  const end = Date.now() + budget;
  let value;
  for (;;) {
    try { value = await fn(); } catch (e) { value = undefined; }
    if (value || Date.now() > end) return value;
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** A text with its white space folded. */
function fold(s) {
  return String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim();
}

/** Whether a text holds another, letter case and white space ignored. */
function holds(haystack, needle) {
  return fold(haystack).toLowerCase().includes(fold(needle).toLowerCase());
}

/** Whether two texts are the same, letter case and white space ignored. */
function same(a, b) {
  return fold(a).toLowerCase() === fold(b).toLowerCase();
}

/** A regular expression that matches a text exactly, white space folded (for Playwright's hasText and names). */
function exactly(text) {
  return new RegExp(`^\\s*${fold(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')}\\s*$`, 'i');
}

/** A list of quoted texts, for a message: "a", "b" or none. */
function quoted(list) {
  return list.length ? list.map((t) => `"${fold(t)}"`).join(', ') : 'none';
}

/** A comma-separated list of the step ("a, b, c") as its items. */
function list(text) {
  return String(text || '').split(',').map(fold).filter(Boolean);
}

/**
 * Whether the site still draws its first screen: the page is not hydrated yet (the app's own flag, the one its own
 * end-to-end tests wait on: until then a form sends itself as a plain page load and a click does nothing), or it has
 * drawn neither its layout nor a form.
 */
async function loading(page) {
  return page.evaluate(() => {
    const app = typeof window.useNuxtApp === 'function' ? window.useNuxtApp() : null;
    if (!app || app.isHydrating !== false) return true;
    return !document.querySelector('form, .layout, .sidebar, .auth, .placeholder');
  }).catch(() => true);
}

/** Wait until the page has loaded, its requests have come back (webship-js's settle), and the app has drawn. */
async function settle(page, budget = WAIT.page) {
  await page.waitForLoadState('load', { timeout: budget }).catch(() => {});
  await webship.smartSettle(page, Math.min(budget, 3000)).catch(() => {});
  const drawn = await until(async () => !(await loading(page)), budget);
  if (!drawn) throw failure(page, 'The site kept drawing its first screen.', { hint: 'Open the page in a browser; the site may still be starting, or its scripts failed to load.' });
}

/** Open an address of the site and wait until its page has settled; returns the response. */
async function go(page, address) {
  let response = null;
  for (let i = 0; ; i += 1) {
    try {
      response = await page.goto(address, { waitUntil: 'domcontentloaded', timeout: WAIT.page });
      break;
    } catch (e) {
      // A redirect of the site's own (after a sign-in or a sign-out) cuts the first navigation short.
      if (i >= 2 || !/ERR_ABORTED|interrupted|ERR_NETWORK_CHANGED|NS_BINDING_ABORTED/i.test(e.message)) throw e;
    }
  }
  await settle(page);
  return response;
}

/** Whether a response is the site's API answering a request of this method to an address that holds this path (or matches it). */
function isApi(r, method, path) {
  const address = r.url().split('?')[0];
  return r.request().method() === method && address.includes('/api/') && (path instanceof RegExp ? path.test(address) : address.includes(path));
}

/**
 * Do something on the page and wait for the response of the site's API to the request it sends (a method and a part
 * of the address, such as POST and "/database/fields/table/"). Returns the response, or null when no such request went
 * out within the budget.
 */
async function doAndAwait(page, action, method, path, budget = WAIT.request) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, method, path), { timeout: budget }).catch(() => null),
    action(),
  ]);
  return response;
}

/** The session the browser holds for the site (its cookies), or null. */
async function storedSession(world) {
  const cookies = await world.page.context().cookies(base(world)).catch(() => []);
  const kept = cookies.filter((c) => SESSION_COOKIES.includes(c.name));
  return kept.some((c) => c.name === 'jwt_token') ? kept : null;
}

/** Forget the browser's session on the site: a visitor. The newest session of the account signed in is kept first. */
async function dropSession(world) {
  if (world.amSignedIn && sessions.has(world.amSignedIn)) await keepSession(world, world.amSignedIn);
  const host = new URL(base(world)).hostname;
  for (const name of SESSION_COOKIES) await world.page.context().clearCookies({ name, domain: host }).catch(() => {});
  world.amSignedIn = '';
}

/** Put a session (its cookies) back in the browser. */
async function putSession(world, cookies) {
  await world.page.context().addCookies(cookies);
}

/**
 * The account the site knows this browser's session as, or null: { email, name, staff }. The site's API is asked with
 * the browser's refresh token, the way the site's own pages ask it. The answer holds a new refresh token, and the one
 * sent is revoked: the new one goes into the browser's cookies, as another tab of the site puts it there, so the
 * browser keeps a session the site accepts.
 */
async function currentUser(world) {
  const session = await storedSession(world);
  if (!session) return null;
  const token = session.find((c) => c.name === 'jwt_token').value;
  const answer = await webship.sendRequest(world, { method: 'POST', url: url(world, '/api/user/token-refresh/'), data: { refresh_token: token } });
  if (answer.status !== 200 || !answer.data || typeof answer.data !== 'object') return null;
  await putRotated(world, session, answer.data);
  const user = answer.data.user || {};
  if (!user.username) return null;
  return { email: user.username, name: user.first_name || '', staff: Boolean(user.is_staff) };
}

/**
 * Put the refresh token and the session id a refresh answered with into the browser's cookies, in place of the ones it
 * revoked; each cookie keeps its own domain, path and flags. A site that does not rotate its refresh tokens answers
 * none, and the cookies stay as they are.
 */
async function putRotated(world, session, answer) {
  const values = { jwt_token: answer.refresh_token, user_session: answer.user_session };
  const rotated = session.filter((c) => values[c.name]).map((c) => Object.assign({}, c, { value: values[c.name] }));
  if (rotated.length) await world.page.context().addCookies(rotated);
}

/** Keep the browser's session as the newest session of an account, the one to put back next time. */
async function keepSession(world, handle) {
  const session = await storedSession(world);
  if (session) sessions.set(handle, session);
  world.amSignedIn = handle;
}

/** The sign-in form on the page: its fields and its button. */
function loginForm(page) {
  const form = page.locator('form').filter({ has: page.locator('input[type="password"]') }).first();
  return {
    form,
    email: form.locator('input[type="email"]').first(),
    password: form.locator('input[type="password"]').first(),
    button: form.getByRole('button', { name: exactly('Login') }),
  };
}

/** The refusal the open form shows: its alert (a title and a text) and the errors under its fields, or ''. */
async function refusal(page) {
  const alerts = await page.locator('.alert--error').evaluateAll((es) => es.filter((e) => e.getClientRects().length).map((e) => e.innerText)).catch(() => []);
  const errors = await page.locator('form .control__messages--error').evaluateAll((es) => es.filter((e) => e.getClientRects().length).map((e) => e.innerText)).catch(() => []);
  return [...alerts, ...errors].map(fold).filter(Boolean).join(' / ');
}

/**
 * Fill in the sign-in form with an email address and a password, and send it. It asserts nothing. A form the browser
 * refuses by itself (an empty or a wrong email address) sends no request: the step waits only for the page to settle.
 */
async function submitLogin(world, email, password) {
  const page = world.page;
  await go(page, url(world, '/login'));
  const form = loginForm(page);
  if (!(await until(() => form.email.isVisible(), WAIT.page))) {
    if (await currentUser(world)) throw failure(page, 'The site shows no sign-in form: the browser is signed in already.', { hint: 'Sign out first ("Given I am not logged in").' });
    throw failure(page, 'The site shows no sign-in form.', { hint: 'Open /login in a browser; its scripts may have failed to load.' });
  }
  await form.email.fill(email);
  await form.password.fill(password);
  // The fields are checked when they lose the focus: a click elsewhere first, so an empty field shows its error.
  await form.password.blur();
  const response = await doAndAwait(page, () => form.button.click(), 'POST', '/user/token-auth/', email && password ? WAIT.request : 2000);
  if (response && response.status() === 200) {
    await until(() => !/\/login/.test(page.url()), WAIT.page);
  } else {
    await until(async () => Boolean(await refusal(page)), WAIT.element);
  }
  await settle(page);
}

/**
 * Log in with an account of the users registry: the first time in a run through the sign-in form, after that by
 * putting its session back. Either way the site must then know the session as that account's.
 */
async function signInAs(world, handle) {
  const page = world.page;
  const user = resolveUser(world, handle);
  const isUser = (me) => Boolean(me && same(me.email, user.email));
  if (world.amSignedIn === handle && isUser(await currentUser(world))) {
    await keepSession(world, handle);
    return;
  }
  await dropSession(world);
  const kept = sessions.get(handle);
  if (kept) {
    await putSession(world, kept);
    if (isUser(await currentUser(world))) {
      await keepSession(world, handle);
      // A page of the site that is open draws the account it loaded with: open it again for the new one.
      if (page.url().startsWith(base(world)) && !/\/login|\/signup/.test(page.url())) await go(page, page.url());
      return;
    }
    sessions.delete(handle);
    await dropSession(world);
  }
  await submitLogin(world, user.email, user.password);
  // The site sets the session's cookies with the page it opens after the sign-in: ask until it knows the account.
  if (!isUser(await webship.readUntil(world, () => currentUser(world), isUser, webship.waitBudget(world)))) {
    const said = await refusal(page);
    throw failure(page, `The "${handle}" user could not log in${said ? `: ${said}` : '.'}`, { hint: `Check its email address and password in worldParameters.users; the build of the site makes the account "${user.email}".` });
  }
  await keepSession(world, handle);
}

/** Wait until the signed-in layout has drawn (its sidebar with the account's name at its foot). */
async function layoutReady(page) {
  const ready = await until(async () => {
    if (/\/login/.test(page.url())) return 'login';
    if (await page.locator('.sidebar__foot').first().isVisible().catch(() => false)) return 'layout';
    return '';
  }, WAIT.page);
  if (ready === 'login') throw failure(page, 'The site asks to sign in instead of showing its pages.', { hint: 'Log in first ("Given I am a logged in user with the "member" user").' });
  if (!ready) throw failure(page, 'The site did not draw its sidebar.', { hint: 'Open the page in a browser; its scripts may have failed to load.' });
  await settle(page);
}

/** The open menu or popover of the page (a context), the last one opened, or null. */
async function openContext(page) {
  const all = page.locator('.context');
  const n = await all.count();
  for (let i = n - 1; i >= 0; i -= 1) {
    const c = all.nth(i);
    const shown = await c.evaluate((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden').catch(() => false);
    if (shown) return c;
  }
  return null;
}

/** Wait for a menu or a popover to open, or fail with what to do. */
async function needContext(page, what) {
  const c = await until(() => openContext(page), WAIT.element);
  if (!c) throw failure(page, `The ${what} did not open.`, { hint: 'Open the page in a browser and try it by hand.' });
  return c;
}

/** Close every open menu and popover (a press of Escape, then a click on the page's empty corner). */
async function closeContexts(page) {
  for (let i = 0; i < 3 && (await openContext(page)); i += 1) {
    await page.keyboard.press('Escape').catch(() => {});
    if (await openContext(page)) await page.mouse.click(5, 5).catch(() => {});
    await until(async () => !(await openContext(page)), 1500);
  }
}

/** The open dropdown's list (a select of a menu or a form), and its items. */
function dropdownItems(page) {
  return page.locator('.dropdown__items:not(.hidden) .select__items > li');
}

/** Choose an item of the open dropdown by its text. */
async function chooseInDropdown(page, text) {
  const item = dropdownItems(page).filter({ hasText: exactly(text) }).first();
  if (!(await until(() => item.isVisible(), WAIT.element))) {
    const offered = (await dropdownItems(page).allInnerTexts().catch(() => [])).map(fold).filter(Boolean);
    throw failure(page, `The list offers no "${text}"; it offers ${quoted(offered)}.`, { hint: 'An item is named by the text the list shows.' });
  }
  await item.click();
}

/** The open modal (a dialog, such as an expanded row), or null. */
async function openModal(page) {
  const m = page.locator('.modal__box').last();
  return (await m.isVisible().catch(() => false)) ? m : null;
}

/** The site's API, as the manager (worldParameters.manager), through a request client of its own. */
async function api(world, method, path, body, retried = false) {
  if (!apiClient) {
    const { request } = require('playwright');
    const manager = resolveUser(world, settings(world).manager);
    const client = await request.newContext({ baseURL: base(world), ignoreHTTPSErrors: true });
    const r = await client.post('/api/user/token-auth/', { data: { email: manager.email, password: manager.password }, failOnStatusCode: false });
    const out = await r.json().catch(() => ({}));
    if (r.status() !== 200 || !out.access_token) {
      await client.dispose();
      throw failure(world.page, 'The manager could not sign in to the site\'s API.', { hint: 'Check the email address and password of the manager in worldParameters.users.' });
    }
    apiClient = client;
    apiToken = out.access_token;
  }
  const r = await apiClient.fetch(`/api/${path}`, {
    method, data: body, failOnStatusCode: false,
    headers: { Authorization: `JWT ${apiToken}`, Accept: 'application/json' },
  });
  // The access token lasts minutes: sign in again, once, when it has run out.
  if (r.status() === 401 && !retried) {
    await apiClient.dispose().catch(() => {});
    apiClient = null;
    return api(world, method, path, body, true);
  }
  const text = await r.text().catch(() => '');
  let out = null;
  try { out = text ? JSON.parse(text) : null; } catch (e) { out = null; }
  if (r.status() >= 400) throw failure(world.page, `The site's API refused ${method} /api/${path} (${r.status()}): ${(out && (out.detail || out.error)) || ''}`, { hint: 'Read the site\'s log.' });
  return out;
}

/** The tables of every database of the workspaces the manager is in: [{ workspace, database, table }]. */
async function allTables(world) {
  const out = [];
  for (const ws of (await api(world, 'GET', 'workspaces/')) || []) {
    for (const app of (await api(world, 'GET', `applications/workspace/${ws.id}/`)) || []) {
      if (app.type !== 'database') continue;
      for (const t of (await api(world, 'GET', `database/tables/database/${app.id}/`)) || []) out.push({ workspace: ws, database: app, table: t });
    }
  }
  return out;
}

Before(async function () {
  current = this;
  this.amSecrets = [];
  this.amSignedIn = '';
  // What the scenario made or changed, put back after it: rows, fields, views, filters, sorts, hidden fields.
  this.amMade = false;
});

After(async function () {
  // The site's pages got a new refresh token on each load and revoked the one before: the session to put back next
  // time is the one the browser ends the scenario with.
  if (this.page && this.amSignedIn && sessions.has(this.amSignedIn)) await keepSession(this, this.amSignedIn);
  if (!this.page || !this.amMade) return;
  const named = (t) => String(t || '').startsWith(PREFIX);
  const trashes = new Set();
  for (const { workspace, database, table } of await allTables(this).catch(() => [])) {
    trashes.add(`${workspace.id}/?application_id=${database.id}`);
    for (const v of (await api(this, 'GET', `database/views/table/${table.id}/?include=filters,sortings`).catch(() => [])) || []) {
      if (named(v.name)) { await api(this, 'DELETE', `database/views/${v.id}/`).catch(() => {}); continue; }
      for (const f of v.filters || []) await api(this, 'DELETE', `database/views/filter/${f.id}/`).catch(() => {});
      for (const s of v.sortings || []) await api(this, 'DELETE', `database/views/sort/${s.id}/`).catch(() => {});
      if (v.type === 'grid') {
        const options = ((await api(this, 'GET', `database/views/${v.id}/field-options/`).catch(() => null)) || {}).field_options || {};
        const hidden = Object.entries(options).filter(([, o]) => o.hidden).map(([id]) => id);
        if (hidden.length) {
          await api(this, 'PATCH', `database/views/${v.id}/field-options/`, { field_options: Object.fromEntries(hidden.map((id) => [id, { hidden: false }])) }).catch(() => {});
        }
      }
    }
    for (const f of (await api(this, 'GET', `database/fields/table/${table.id}/`).catch(() => [])) || []) {
      if (named(f.name) && !f.primary) await api(this, 'DELETE', `database/fields/${f.id}/`).catch(() => {});
    }
    const rows = ((await api(this, 'GET', `database/rows/table/${table.id}/?size=200`).catch(() => null)) || {}).results || [];
    for (const row of rows) {
      if (Object.values(row).some((v) => named(v))) await api(this, 'DELETE', `database/rows/table/${table.id}/${row.id}/`).catch(() => {});
    }
  }
  // What the scenario deleted went to the trash of its database: emptied, so the next run finds it as the build left it.
  for (const where of trashes) await api(this, 'DELETE', `trash/workspace/${where}`).catch(() => {});
});

module.exports = {
  WAIT, PREFIX, failure, friendly, hide, base, url, settings, resolveUser, until, fold, holds, same, exactly, quoted, list,
  loading, settle, go, isApi, doAndAwait, storedSession, dropSession, putSession, putRotated, keepSession, currentUser,
  loginForm, refusal, submitLogin, signInAs, layoutReady, openContext, needContext, closeContexts, dropdownItems,
  chooseInDropdown, openModal, api, allTables,
};
