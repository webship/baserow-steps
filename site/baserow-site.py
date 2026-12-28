#!/usr/bin/env python3
"""The test site of the pack, through the no-code database's own API (its open-source edition).

    printf '%s\\n' "$PASSWORD" | python3 baserow-site.py <command> <site address>

Commands:
  first     the first account administrator (staff) only, when the site has none
  accounts  the accounts (administrator, member, non_member), the workspace "Webship" with administrator as its admin
            and member as a member, its database "Webship" with the table "Orders" (fields Customer, Status, Total and
            five rows), put back as they were when they changed
  cancel    delete the accounts member and non_member (the first account stays)
  counts    print what the site holds: users, workspaces with their members, databases, tables with their fields,
            views and rows
  tidy      remove what a stopped run of the suite may leave: rows, fields, views, tables, databases and workspaces
            whose name starts with "Webship test"

The password is read on standard input, never on a command line. The first account to sign up becomes the staff
account of the site; this script makes it when the site has none.
"""
import json
import ssl
import sys
import time
import urllib.error
import urllib.request

PREFIX = 'Webship test'
WORKSPACE = 'Webship'
DATABASE = 'Webship'
TABLE = 'Orders'

# The guided tours the site shows a new account over its pages, marked as seen.
GUIDED_TOURS = ['sidebar', 'database', 'builder', 'automation']

ACCOUNTS = [
    # handle, display name, email, workspace permission (None: no workspace)
    ('administrator', 'administrator', 'administrator@example.com', 'ADMIN'),
    ('member', 'member', 'member@example.com', 'MEMBER'),
    ('non_member', 'non_member', 'non_member@example.com', None),
]

STATUS = [('New', 'blue'), ('Paid', 'green'), ('Shipped', 'dark-orange')]

ORDERS = [
    ('Alpha Shop', 'New', 120),
    ('Beta Foods', 'Paid', 80),
    ('Gamma Tools', 'Shipped', 300),
    ('Delta Books', 'Paid', 45),
    ('Epsilon Cafe', 'New', 150),
]

# A change the site refuses because another of its operations holds the field or the table (a 409
# ERROR_FAILED_TO_LOCK_FIELD_DUE_TO_CONFLICT or ..._TABLE_...: it works on a new table in the background for a moment)
# is sent again, as its answer asks, up to this many times, 3 seconds apart.
CONFLICT_TRIES = 10

CONTEXT = ssl.create_default_context()
CONTEXT.check_hostname = False
CONTEXT.verify_mode = ssl.CERT_NONE


class ApiError(Exception):
    def __init__(self, status, body):
        super().__init__(f'{status}: {body[:400]}')
        self.status = status
        self.body = body


class Site:
    def __init__(self, url, password):
        self.url = url.rstrip('/')
        self.password = password
        self.tokens = {}

    def call(self, method, path, body=None, token=None, tries=1):
        data = None if body is None else json.dumps(body).encode()
        headers = {'Content-Type': 'application/json', 'Accept': 'application/json'}
        if token:
            headers['Authorization'] = f'JWT {token}'
        for attempt in range(max(tries, CONFLICT_TRIES)):
            request = urllib.request.Request(f'{self.url}/api/{path}', data=data, method=method, headers=headers)
            try:
                with urllib.request.urlopen(request, context=CONTEXT, timeout=120) as response:
                    text = response.read().decode()
                    return json.loads(text) if text else None
            except urllib.error.HTTPError as error:
                text = error.read().decode(errors='replace')
                starting = error.code >= 500 and attempt + 1 < tries
                busy = error.code == 409 and '"ERROR_FAILED_TO_LOCK_' in text and attempt + 1 < CONFLICT_TRIES
                if starting or busy:
                    time.sleep(3)
                    continue
                raise ApiError(error.code, text) from None
            except urllib.error.URLError:
                if attempt + 1 < tries:
                    time.sleep(3)
                    continue
                raise
        return None

    def sign_in(self, email):
        if email not in self.tokens:
            answer = self.call('POST', 'user/token-auth/', {'email': email, 'password': self.password}, tries=5)
            self.tokens[email] = answer['access_token']
        return self.tokens[email]

    def try_sign_in(self, email):
        try:
            return self.sign_in(email)
        except ApiError as error:
            if error.status in (400, 401):
                return None
            raise

    def sign_up(self, name, email):
        answer = self.call('POST', 'user/', {'name': name, 'email': email, 'password': self.password,
                                              'language': 'en', 'authenticate': True}, tries=5)
        token = answer.get('access_token') or self.sign_in(email)
        self.tokens[email] = token
        return token

    def admin(self):
        return self.sign_in(ACCOUNTS[0][2])


def finish_onboarding(site, token):
    """The site asks a new account a few questions on its first visit, and shows guided tours: answered once here."""
    site.call('PATCH', 'user/account/', {'completed_onboarding': True, 'language': 'en',
                                         'completed_guided_tours': GUIDED_TOURS}, token=token)


def workspace_of(site, token, name):
    for item in site.call('GET', 'workspaces/', token=token):
        workspace = item.get('workspace', item)
        if item.get('name', workspace.get('name')) == name:
            return item
    return None


def ensure_first(site):
    admin_email = ACCOUNTS[0][2]
    token = site.try_sign_in(admin_email)
    if not token:
        token = site.sign_up(ACCOUNTS[0][1], admin_email)
        print('Made the first account administrator (staff).')
    finish_onboarding(site, token)
    return token


def ensure_accounts(site):
    token = ensure_first(site)
    for handle, name, email, _permission in ACCOUNTS[1:]:
        other = site.try_sign_in(email)
        if not other:
            other = site.sign_up(name, email)
            print(f'Made the account {handle}.')
        finish_onboarding(site, other)

    # Settings of the instance the suite relies on: sign-up stays open (the suite tests its refusals only).
    site.call('PATCH', 'settings/update/', {'allow_new_signups': True, 'allow_signups_via_workspace_invitations': True},
              token=token)

    # The workspace "Webship", its admin and its member; every other workspace of an account is left as it is.
    workspace = workspace_of(site, token, WORKSPACE)
    if not workspace:
        site.call('POST', 'workspaces/', {'name': WORKSPACE}, token=token)
        workspace = workspace_of(site, token, WORKSPACE)
        print(f'Made the workspace "{WORKSPACE}".')
    workspace_id = workspace['id']
    members = {user['email']: user for user in site.call('GET', f'workspaces/users/workspace/{workspace_id}/', token=token)}
    for handle, _name, email, permission in ACCOUNTS[1:]:
        if permission is None:
            if email in members:
                site.call('DELETE', f'workspaces/users/{members[email]["id"]}/', token=token)
                print(f'Removed {handle} from the workspace "{WORKSPACE}".')
            continue
        if email in members:
            if members[email]['permissions'] != permission:
                site.call('PATCH', f'workspaces/users/{members[email]["id"]}/', {'permissions': permission}, token=token)
            continue
        pending = [i for i in site.call('GET', f'workspaces/invitations/workspace/{workspace_id}/', token=token)
                   if i['email'] == email]
        invitation = pending[0] if pending else site.call(
            'POST', f'workspaces/invitations/workspace/{workspace_id}/',
            {'email': email, 'permissions': permission, 'message': '', 'base_url': f'{site.url}/workspace-invitation'},
            token=token)
        site.call('POST', f'workspaces/invitations/{invitation["id"]}/accept/', token=site.sign_in(email))
        print(f'Added {handle} to the workspace "{WORKSPACE}" ({permission}).')
    return token, workspace_id


def ensure_data(site, token, workspace_id):
    applications = site.call('GET', f'applications/workspace/{workspace_id}/', token=token)
    database = next((a for a in applications if a['type'] == 'database' and a['name'] == DATABASE), None)
    if not database:
        database = site.call('POST', f'applications/workspace/{workspace_id}/', {'type': 'database', 'name': DATABASE},
                             token=token)
        print(f'Made the database "{DATABASE}".')
    tables = site.call('GET', f'database/tables/database/{database["id"]}/', token=token)
    table = next((t for t in tables if t['name'] == TABLE), None)
    if not table:
        data = [['Customer', 'Status', 'Total']] + [[c, s, str(t)] for c, s, t in ORDERS]
        table = site.call('POST', f'database/tables/database/{database["id"]}/',
                          {'name': TABLE, 'data': data, 'first_row_header': True}, token=token)
        print(f'Made the table "{TABLE}".')
    table_id = table['id']
    fields = {f['name']: f for f in site.call('GET', f'database/fields/table/{table_id}/', token=token)}
    for name, field in fields.items():
        if name not in ('Customer', 'Status', 'Total') and not field['primary']:
            site.call('DELETE', f'database/fields/{field["id"]}/', token=token)
    if fields['Customer']['type'] != 'text' or not fields['Customer']['primary']:
        raise SystemExit('The table "Orders" has no primary text field "Customer": build the site again.')
    if 'Status' not in fields or fields['Status']['type'] != 'single_select':
        options = [{'value': value, 'color': color} for value, color in STATUS]
        if 'Status' in fields:
            site.call('PATCH', f'database/fields/{fields["Status"]["id"]}/',
                      {'type': 'single_select', 'select_options': options}, token=token)
        else:
            site.call('POST', f'database/fields/table/{table_id}/',
                      {'name': 'Status', 'type': 'single_select', 'select_options': options}, token=token)
    if 'Total' not in fields or fields['Total']['type'] != 'number':
        if 'Total' in fields:
            site.call('PATCH', f'database/fields/{fields["Total"]["id"]}/',
                      {'type': 'number', 'number_decimal_places': 0}, token=token)
        else:
            site.call('POST', f'database/fields/table/{table_id}/',
                      {'name': 'Total', 'type': 'number', 'number_decimal_places': 0}, token=token)

    # The rows: the five orders, each once, with their values.
    rows = site.call('GET', f'database/rows/table/{table_id}/?user_field_names=true&size=200', token=token)['results']
    by_customer = {}
    for row in rows:
        customer = row.get('Customer') or ''
        if customer in by_customer or customer not in {c for c, _s, _t in ORDERS}:
            site.call('DELETE', f'database/rows/table/{table_id}/{row["id"]}/', token=token)
        else:
            by_customer[customer] = row
    for customer, status, total in ORDERS:
        values = {'Customer': customer, 'Status': status, 'Total': str(total)}
        row = by_customer.get(customer)
        current = None if not row else {'Customer': row.get('Customer'), 'Status': (row.get('Status') or {}).get('value'),
                                         'Total': str(row.get('Total')) if row.get('Total') is not None else None}
        if row and current == values:
            continue
        if row:
            site.call('PATCH', f'database/rows/table/{table_id}/{row["id"]}/?user_field_names=true', values, token=token)
        else:
            site.call('POST', f'database/rows/table/{table_id}/?user_field_names=true', values, token=token)

    # The views: the table keeps one grid view, "Grid", with no filter, sort or hidden field.
    views = site.call('GET', f'database/views/table/{table_id}/?include=filters,sortings', token=token)
    grids = [v for v in views if v['type'] == 'grid']
    for view in views:
        if view['name'].startswith(PREFIX):
            site.call('DELETE', f'database/views/{view["id"]}/', token=token)
    for view in grids:
        for item in view.get('filters', []):
            site.call('DELETE', f'database/views/filter/{item["id"]}/', token=token)
        for item in view.get('sortings', []):
            site.call('DELETE', f'database/views/sort/{item["id"]}/', token=token)
    return database['id'], table_id


def counts(site):
    token = site.admin()
    lines = []
    users = site.call('GET', 'admin/users/?size=100', token=token)['results']
    for user in sorted(users, key=lambda u: u['username']):
        lines.append(f'user {user["username"]} staff={user["is_staff"]} active={user["is_active"]}')
    for item in sorted(site.call('GET', 'workspaces/', token=token), key=lambda w: w['name']):
        members = site.call('GET', f'workspaces/users/workspace/{item["id"]}/', token=token)
        lines.append(f'workspace {item["name"]}: ' + ', '.join(sorted(f'{m["email"]}={m["permissions"]}' for m in members)))
        for app in sorted(site.call('GET', f'applications/workspace/{item["id"]}/', token=token), key=lambda a: a['name']):
            lines.append(f'  application {app["type"]} {app["name"]}')
            if app['type'] != 'database':
                continue
            for table in sorted(site.call('GET', f'database/tables/database/{app["id"]}/', token=token), key=lambda t: t['name']):
                fields = site.call('GET', f'database/fields/table/{table["id"]}/', token=token)
                views = site.call('GET', f'database/views/table/{table["id"]}/?include=filters,sortings', token=token)
                rows = site.call('GET', f'database/rows/table/{table["id"]}/?user_field_names=true&size=200', token=token)
                lines.append(f'    table {table["name"]}: fields ' + ', '.join(sorted(f'{f["name"]}:{f["type"]}' for f in fields)))
                lines.append('      views ' + ', '.join(sorted(f'{v["name"]}:{v["type"]}:{len(v.get("filters", []))}f{len(v.get("sortings", []))}s' for v in views)))
                for row in sorted(rows['results'], key=lambda r: str(r.get('Customer') or r['id'])):
                    lines.append('      row ' + json.dumps({k: (v.get('value') if isinstance(v, dict) else v)
                                                           for k, v in row.items() if k not in ('id', 'order')}, sort_keys=True))
    print('\n'.join(lines))


def tidy(site):
    token = site.admin()
    removed = 0
    for item in site.call('GET', 'workspaces/', token=token):
        if item['name'].startswith(PREFIX):
            site.call('DELETE', f'workspaces/{item["id"]}/', token=token)
            removed += 1
            continue
        for app in site.call('GET', f'applications/workspace/{item["id"]}/', token=token):
            if app['name'].startswith(PREFIX):
                site.call('DELETE', f'applications/{app["id"]}/', token=token)
                removed += 1
                continue
            if app['type'] != 'database':
                continue
            for table in site.call('GET', f'database/tables/database/{app["id"]}/', token=token):
                if table['name'].startswith(PREFIX):
                    site.call('DELETE', f'database/tables/{table["id"]}/', token=token)
                    removed += 1
                    continue
                for view in site.call('GET', f'database/views/table/{table["id"]}/', token=token):
                    if view['name'].startswith(PREFIX):
                        site.call('DELETE', f'database/views/{view["id"]}/', token=token)
                        removed += 1
                for field in site.call('GET', f'database/fields/table/{table["id"]}/', token=token):
                    if field['name'].startswith(PREFIX) and not field['primary']:
                        site.call('DELETE', f'database/fields/{field["id"]}/', token=token)
                        removed += 1
                rows = site.call('GET', f'database/rows/table/{table["id"]}/?size=200', token=token)['results']
                for row in rows:
                    if any(isinstance(v, str) and v.startswith(PREFIX) for v in row.values()):
                        site.call('DELETE', f'database/rows/table/{table["id"]}/{row["id"]}/', token=token)
                        removed += 1
    print(f'Removed {removed} item(s) named "{PREFIX} ...".')


def cancel(site):
    token = site.admin()
    for user in site.call('GET', 'admin/users/?size=100', token=token)['results']:
        if user['username'] in [email for _h, _n, email, _p in ACCOUNTS[1:]]:
            site.call('DELETE', f'admin/users/{user["id"]}/', token=token)
            print(f'Deleted the account {user["username"]}.')


def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    command, url = sys.argv[1], sys.argv[2]
    password = sys.stdin.readline().rstrip('\n')
    if not password:
        raise SystemExit('The password is read on standard input.')
    site = Site(url, password)
    if command == 'first':
        ensure_first(site)
        print('The first account is in place.')
    elif command == 'accounts':
        token, workspace_id = ensure_accounts(site)
        ensure_data(site, token, workspace_id)
        print('The accounts and the test data are in place.')
    elif command == 'counts':
        counts(site)
    elif command == 'tidy':
        tidy(site)
    elif command == 'cancel':
        cancel(site)
    else:
        raise SystemExit(__doc__)


if __name__ == '__main__':
    main()
