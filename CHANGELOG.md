# Changelog

## 2.0.1 (2026-12-28)

- A session put back from an earlier scenario keeps working: the site rotates its refresh tokens, and the pack now keeps
  the newest one; "I should be logged in as" opens the dashboard when the browser shows no page of the site (#6).
- The site's first start leaves out the template import, which could stop its container; the build stops at once with
  the site's log when the container stops (#4).
- The build sends a change again when the site is still busy with its field or table (#8).
- Requires webship-js ^2.0.25.

## 2.0.0

- The first release: steps for signing in and out, the sign-up form's refusals, the workspaces and their members, the
  admin pages, a table's grid (fields, rows, the count, the search, filters, sorts and hidden fields), adding, changing,
  expanding and deleting rows, adding and deleting fields, and creating, switching and deleting views, proven on the
  open-source edition 3.0.2 built in DDEV.
