<p align="center"><img src="https://raw.githubusercontent.com/webship/baserow-steps/2.0.x/assets/logo.svg" alt="Baserow logo" width="120"></p>

# baserow-steps

[![Test](https://github.com/webship/baserow-steps/actions/workflows/test.yml/badge.svg)](https://github.com/webship/baserow-steps/actions/workflows/test.yml)

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship-js/baserow-steps) · [GitHub](https://github.com/webship/baserow-steps) · [Issues](https://github.com/webship/baserow-steps/issues) · [Changelog](https://github.com/webship/baserow-steps/blob/2.0.x/CHANGELOG.md) · [Webship-js](https://webship.co/docs/webship-js/2.0.x)
<!-- links:end -->

Cucumber step definitions for testing Baserow, the open-source no-code database and app builder (its open-source
edition), with [webship-js](https://webship.co/docs/webship-js/2.0.x), a BDD browser automation harness built on
Playwright and Cucumber-js. The pack covers what people do with the data of a workspace:

- **signing in and out**: an account of the users registry by its handle, the sign-in form and its refusals, who the
  session is, signing out, and the sign-up form's refusals;
- **workspaces**: the workspaces an account belongs to, its role in each, the databases they hold, the members of a
  workspace (its admins only), and the instance's admin pages (staff accounts only) with their refusals;
- **a table's grid**: opening a table of a database, its fields, its rows and the count at its foot, a cell, a column
  read top to bottom, the search, the filters, the sorts and the hidden fields of a view;
- **rows**: adding a row, changing a cell, the expanded row (its fields, a select's options), deleting a row;
- **fields and views**: adding and deleting a field of a kind, creating a view of a kind, switching views, deleting a
  view.

The site is a single-page application. It keeps the session in a cookie, draws a table's grid in two halves (the
primary field on the left, the other fields on the right), and saves a filter, a sort or a hidden field on the view at
once, for every member of the workspace. Every step waits for the page to be hydrated (the app's own flag), for the
requests it sends to come back, and for what it looks for. No step waits on the clock.

What a scenario makes is removed at its end, even when it fails, through the site's own API by the manager account: the
rows, fields and views whose name starts with "Webship test", the filters, sorts and hidden fields of the table's views,
and the trash of the database.

No step phrase names the platform: a scenario reads `When I filter the grid where "Customer" contains "Beta"` and
`Then the row with "Beta Foods" should show "Paid" in the field "Status"`.

The pack tests the open-source edition only: no licence key, no premium or enterprise feature, no hosted service and
no account of the vendor. Baserow's open-source edition is under the MIT licence; the `premium/` and `enterprise/`
folders of its repository are under licences of their own and are not used. The pack only runs the site, and none of
its code is in this repository.

CI builds a real site with [DDEV](https://ddev.com) on the runner (the official all-in-one image `baserow/baserow`
3.0.2, the accounts, the workspace and the table of the suite), runs the whole suite against it twice on every push and
pull request, checks after each run that the site holds what it held before, then runs the assertions that must fail.
See [The test site](#the-test-site) and [`.github/workflows/test.yml`](.github/workflows/test.yml).

## Logging in first

Most scenarios start by logging in, so these are the steps to know first:

| Step | What it does |
| --- | --- |
| `Given I am a logged in user with the "member" user` | Logs in as an account of the users registry, by its handle. The first time in a run through the form, then its session is put back |
| `When I log in with the "member" user` | Fills and sends the sign-in form, and asserts nothing: for scenarios about the sign-in itself |
| `When I log in as "member@example.com" with the password "…"` | The sign-in form with an email address and a password as typed |
| `Given I am not logged in` | The browser forgets its session: a visitor |
| `Then I should be logged in as "member"` / `Then I should not be logged in` | The site's own API knows the session as that account, or none |
| `When I sign out` | The account's menu at the foot of the sidebar, and its "Log out" |
| `Then the login should be refused with "…"` / `Then the sign-up should be refused with "…"` | The form refused what it was sent |
| `Then I should see the sign-in form` / `should not see` | The sign-in form |

```gherkin
Scenario: A member signs in and out
  Given I am not logged in
  When I log in with the "member" user
  Then I should be logged in as "member"
  When I sign out
  Then I should not be logged in
```

## From nothing to a green run

What the machine needs: Docker, [DDEV](https://ddev.com), git, python3, and Node.js 24 or later with npm. The site runs
in one container of the project (its web front end, its API, its workers, its database and its cache), capped at 2 GB;
it uses about 1.5 GB. Its image is about 2 GB on disk.

**1. The site.** Either way makes the same site: the open-source edition 3.0.2, the accounts `administrator`, `member`
and `non_member` (each `@example.com`), the workspace "Webship" and its database "Webship" with the table "Orders" (five
rows), see [The test site](#the-test-site).

The pack's own build script (the one CI runs) makes it in a DDEV project; its accounts have the password `dD.123123ddd`:

```bash
git clone https://github.com/webship/baserow-steps.git
SITE_DIR="$PWD/baserow-site" baserow-steps/.github/scripts/build-ddev-site.sh
```

The site answers at `https://baserowsteps.ddev.site`.

In the [Webship Workspace](https://github.com/webship/workspace) (container-based, DDEV by default), its plugin for
this platform builds the same site in a sites folder and wires this pack into the testing setup of the site. Its
accounts are the same three, with the workspace's shared password. A new workspace has the `dev/` sites folder:

```bash
bash core/scripts/plugins.sh --require @webship.co/workspace-baserow --with-needs
bash core/scripts/plugins.sh --activate baserow --with-needs
bash core/scripts/plugins.sh --install baserow
bash dev/cmd-baserow-project.sh baserowsite --install --add-users
bash dev/cmd-tools-testing.sh baserowsite --run
```

That site answers at `https://baserowsite.ddev.site`.

**2. A test project.**

```bash
mkdir site-tests && cd site-tests
npm init -y
npm install --save-dev webship-js @webship-js/baserow-steps
npx init-webship-js
```

**3. `cucumber.js`.** Add the pack's step definitions after webship-js's own, and give the world its parameters:

```javascript
requireModule: ['tsx/cjs'],
require: [
  'node_modules/webship-js/tests/step-definitions/**/*.js',
  'node_modules/@webship-js/baserow-steps/tests/step-definitions/**/*.js',
],
tags: process.env.CUCUMBER_TAGS || 'not @wip and not @must-fail',
worldParameters: {
  // Browser messages that are not the app's fault (see "What the site does that a suite meets").
  javascript: { mode: 'warn', levels: ['error'], ignore: 'status of 40[01]' },
  launchUrl: process.env.LAUNCH_URL || 'https://baserowsteps.ddev.site',
  // The account that removes what a scenario made, through the site's API: an admin of the workspace.
  manager: 'administrator',
  users: {
    administrator: { username: 'administrator', email: 'administrator@example.com', password: process.env.CMS_ADMINISTRATOR_PASSWORD || 'dD.123123ddd' },
    member: { username: 'member', email: 'member@example.com', password: process.env.CMS_MEMBER_PASSWORD || 'dD.123123ddd' },
    non_member: { username: 'non_member', email: 'non_member@example.com', password: process.env.CMS_NON_MEMBER_PASSWORD || 'dD.123123ddd' },
  },
  // … webship-js's own parameters (minWaitTime, screenshot …)
},
```

This repository's own [`cucumber.js`](cucumber.js) is a whole example.

**4. A feature.** Copy one of the pack's features (they ship in
`node_modules/@webship-js/baserow-steps/tests/features/`) into `tests/features/`, or write one:

```gherkin
Feature: The orders
  Scenario: A member narrows the orders
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    And I search the grid for "Gamma"
    Then the grid should show 1 row
    And the row with "Gamma Tools" should show "Shipped" in the field "Status"
```

**5. Run.** Set `LAUNCH_URL` to the site's address (the default is the build script's), and run:

```bash
LAUNCH_URL=https://baserowsteps.ddev.site npx cucumber-js
LAUNCH_URL=https://baserowsite.ddev.site npx cucumber-js       # the Workspace's site
npx cucumber-js tests/features/rows.feature                    # one feature
CUCUMBER_TAGS=@grid npx cucumber-js                            # one tag
```

## Install

```bash
npm install --save-dev webship-js @webship-js/baserow-steps
```

Then add its steps to `cucumber.js`, after those of webship-js, as in [From nothing to a green run](#from-nothing-to-a-green-run).

In the [Webship Workspace](https://webship.co/docs/webship-workspace/1.0.x) (container-based, DDEV by default), the [`@webship.co/workspace-baserow`](https://github.com/webship/workspace-baserow) plugin builds a site and wires this pack into its tests: see [its Install section](https://github.com/webship/workspace-baserow#install).

## Steps

Each step's JSDoc in [`tests/step-definitions/`](tests/step-definitions) gives five ways to write it and what it says
when it fails.

### Signing up

| Step | What it does |
| --- | --- |
| `When I go to the sign-up form` | The sign-up form, as a visitor |
| `When I sign up as "member@example.com" named "Someone" with the password "…"` | The form, sent only when the site must refuse it (a taken email address, a short password, an empty name) |

### Workspaces and the admin pages

| Step | What it does |
| --- | --- |
| `When I go to the workspaces` / `Then the workspaces should include "Webship"` / `should not include` | The workspaces the account belongs to |
| `Then my role in the workspace "Webship" should be "Member"` | The account's role, as the workspace's box shows it |
| `Then the workspace "Webship" should list the database "Webship"` / `should not list` | A database of a workspace |
| `When I go to the members of the workspace "Webship"` / `Then I should not be able to see the members of the workspace "Webship"` | The members page (its admins only) |
| `Then the members should include "member@example.com" with the role "Member"` / `should not include` | A member and their role |
| `When I go to the admin page "Users"` / `Then I should not be able to open the admin page "Users"` | An admin page: Dashboard, Settings, Health, Users, Workspaces (staff accounts only) |
| `Then the admin page should show "member@example.com"` / `should not show` | What the open admin page shows |

### A table's grid

| Step | What it does |
| --- | --- |
| `When I open the table "Orders" of the database "Webship"` | The database's card, then the table in the sidebar |
| `Then the grid should have the fields "Customer, Status, Total"` / `Then the grid should have the field "…"` / `should not have` | The grid's head |
| `Then the grid should show 5 rows` / `Then the grid should count 5 rows` | The rows drawn, and the count at the grid's foot |
| `Then the grid should show a row with "Beta Foods"` / `should not show` | A row by its primary field |
| `Then the row with "Beta Foods" should show "Paid" in the field "Status"` | A cell, by the row and the field |
| `Then the field "Total" should read "45, 80, 120, 150, 300"` | A column from top to bottom |
| `When I search the grid for "Gamma"` | The header's search (the browser's own: nothing is saved) |
| `When I filter the grid where "Customer" contains "Beta"` / `where "Total" is "higher than" "100"` / `When I remove the filters of the grid` | The view's filters |
| `When I sort the grid by "Total" ascending` / `descending` / `When I remove the sorts of the grid` | The view's sorts, from a field's menu |
| `When I hide the field "Total"` | A field's menu, "Hide field" |

### Rows, fields and views

| Step | What it does |
| --- | --- |
| `When I add a row named "Webship test order"` | The "+" at the grid's foot, and the new row's primary field |
| `When I set the field "Total" of the row with "…" to "99"` | A text or number cell, typed in the grid |
| `When I expand the row with "Beta Foods"` / `When I close the expanded row` | The dialog of a row |
| `Then the expanded row should show "Paid" in the field "Status"` | A field of the expanded row |
| `When I fill in the field "Total" of the expanded row with "120"` / `When I choose "Paid" in the field "Status" of the expanded row` | A field of the expanded row, changed |
| `When I delete the row with "…"` | A row's menu, "Delete row" |
| `When I add the field "Webship test notes" of the kind "Single line text"` / `When I delete the field "…"` | A field of the table |
| `When I create the "Grid" view "Webship test grid"` / `When I switch to the view "Grid"` / `When I delete the view "…"` | The views' menu (Grid, Gallery, Form) |
| `Then the views should include "Grid"` / `should not include` / `Then I should be on the view "Grid"` | The table's views |

## Rules of a suite

- **Accounts are configuration.** The build makes them; a scenario never creates or deletes one. The sign-up form is
  tested through its refusals only: the step stops the run if a sign-up went through.
- **What a scenario makes, it removes**, at its end and even when it fails: name its rows, fields and views
  "Webship test ...". The filters, sorts and hidden fields of the table's views are removed after any scenario that
  changed one, and the database's trash is emptied.
- **The manager is an admin of the workspace**: the clean-up uses the site's API with its account, never a step.
- **The test data is read, never changed**: a scenario that edits or deletes a row adds one of its own first.

## What the site does that a suite meets

- Until the page is hydrated, the sign-in form sends itself as a plain page load and a click does nothing: every step
  waits for the app's own flag (the one the platform's own end-to-end tests wait on) before it acts.
- The session is a cookie that holds a refresh token. The steps ask the site's API who it belongs to without ending it.
- A filter, a sort or a hidden field is saved on the view for every member of the workspace at once: two suites that
  filter the same view at the same time see each other's filters. Run one suite at a time against a site.
- A new account is asked a few questions and shown guided tours on its first visit; the build answers them once for
  its accounts.
- A deleted row, field or view goes to the database's trash, from which it can be restored; the clean-up empties it.
- The admin pages answer "Forbidden" to an account that is not staff, and log their 403 answer and the app's own error
  in the browser: the scenario that opens them as a member carries `@js-off`. A refused sign-in or sign-up answers 401
  or 400, which `cucumber.js` leaves out.
- The members page of a workspace opens for its admins only; for a member, its "Members" button leads to another
  settings page.

## Users and roles

The accounts this suite signs in as, each with a real role of Baserow (the build makes them with the site's own API).
The open-source edition has two workspace roles, Admin and Member; the other roles (Builder, Editor, Commenter, Viewer)
belong to the paid editions and are not used.

| User | Role in Baserow | What they can do |
| --- | --- | --- |
| `administrator` | Staff account, Admin of the workspace "Webship" | Everything: the instance's admin pages, the workspace's members and settings, its data |
| `member` | Member of the workspace "Webship" | The workspace's databases, tables, rows, fields and views; not its members, not the admin pages |
| `non_member` | An account in no workspace | Nothing of the workspace "Webship" |

Roles as Baserow documents them: https://baserow.io/user-docs/permissions-overview

## Test users

| Handle | Role | Used for |
| --- | --- | --- |
| `administrator` | the first account (staff), Admin of "Webship" | the members, the admin pages, the clean-up through the site's API |
| `member` | Member of "Webship" | the grid, its rows, fields and views, and the refusals of the members and admin pages |
| `non_member` | in no workspace | what an account outside the workspace does not see |

## The test site

[`.github/scripts/build-ddev-site.sh`](.github/scripts/build-ddev-site.sh) makes it in a DDEV project (`generic`, no
database container of DDEV's own):

1. the official all-in-one image `baserow/baserow` 3.0.2 as a service of the project, capped at 2 GB, with one worker
   of each kind and no templates (the suite uses none), its files and its database in a volume of the project; the
   site sets up its database on its first start (the build waits on its API, not on the image's own health check, and
   stops at once with the site's log when the container stops);
2. the project's web server passes every request on to it (`.ddev/nginx_full/nginx-site.conf`), with the upgrade its
   live connection needs, and answers its own health check;
3. through the site's own API, by the site script ([`site/baserow-site.py`](site/baserow-site.py)): the first account
   `administrator` (staff), the accounts `member` and `non_member`, the questions and guided tours of a new account
   answered, the workspace "Webship" with `member` invited and accepted, and its database "Webship" with the table
   "Orders": the fields Customer (the primary field), Status (a single select: New, Paid, Shipped) and Total (a
   number), and five rows.

The site script reads the password on stdin, never on a command line. `COUNTS_ONLY=1` prints what the site holds
(users, workspaces and their members, databases, tables with their fields, views and rows); `ACCOUNTS_ONLY=1` puts the
accounts and the test data back; `TIDY_ONLY=1` removes what a stopped run may leave.

## Learned from the platform's own tests

The platform's own Playwright suite (the `e2e-tests` folder of the baserow/baserow repository, MIT) gave these flows and
their signals: the wait for the page's hydration before acting, the grid drawn in two halves (`.grid-view__left` and
`.grid-view__right`, row by row at the same index), the sidebar's tree of databases and tables, and the dropdowns'
items. The pack's code is its own.

## The assertions that must fail

[`tests/must-fail/assertions.feature`](tests/must-fail/assertions.feature) asserts what the site is not (an account
the session is not, a role the account does not have, a workspace an account is not in, a table the database does not
have, a row the grid does not show, a value a cell does not hold, a view the table does not have …).
`npm run test:must-fail` runs them and checks that each one fails with its message and a hint, so a step that would
pass anywhere is caught.

## Not covered

- The paid editions' features: the Kanban, Calendar and Timeline views, row comments, the AI field, the extra
  workspace roles, the audit log, single sign-on and the licences page.
- The application builder, the dashboards, the automations and the AI agents of the open-source edition: a later
  version of the pack.
- Emails (invitations, a forgotten password): the test site sends none.

## Logo

The logo is Baserow's mark from [Simple Icons](https://simpleicons.org) 16.37.0 (CC0-1.0), in the brand colour the set
lists (#5190EF). Baserow and its logo are trademarks of their owner; the logo is shown only to name the software the
pack tests, and is not covered by the pack's licence.

## Sponsor

Webship-js, its step packs, Webship Workspace and its plugins are free and open source. If they help your team, please [sponsor Webship](https://webship.co/sponsor). Sponsorship keeps them working with every new release of the platforms they test.

## License

MIT, see [LICENSE](LICENSE).
