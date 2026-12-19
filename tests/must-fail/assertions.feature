@must-fail
Feature: Assertions that must fail
  Each scenario asserts what the test site is not, at its last step. tests/check-must-fail.js runs them and checks that
  each one fails with the message of its description and a hint, so that a step that would pass anywhere is caught.
  They only read the site.

  Scenario: An account is not another
    Fails with: The session is not the "member" user's: the site knows it as "administrator@example.com".
    Given I am a logged in user with the "administrator" user
    Then I should be logged in as "member"

  Scenario: A wrong password is not refused with another message
    Fails with: The login was not refused with "Your account is locked"
    When I log in as "member@example.com" with the password "not-the-right-one"
    Then the login should be refused with "Your account is locked"

  Scenario: A taken email address is not refused with another message
    Fails with: The sign-up was not refused with "The password is too common"
    When I go to the sign-up form
    And I sign up as "member@example.com" named "Someone" with the password "another-one-1"
    Then the sign-up should be refused with "The password is too common"

  Scenario: A signed-in browser is logged in
    Fails with: The browser is logged in as "member@example.com".
    Given I am a logged in user with the "member" user
    Then I should not be logged in

  Scenario: An account in no workspace has none
    Fails with: The workspaces do not include "Webship"; they are none.
    Given I am a logged in user with the "non_member" user
    When I go to the workspaces
    Then the workspaces should include "Webship"

  Scenario: A member is not an admin
    Fails with: The role in the workspace "Webship" is "Member", not "Admin".
    Given I am a logged in user with the "member" user
    Then my role in the workspace "Webship" should be "Admin"

  Scenario: The workspace holds no such database
    Fails with: The workspace "Webship" lists no database "Invoices"; it lists "Webship".
    Given I am a logged in user with the "member" user
    Then the workspace "Webship" should list the database "Invoices"

  Scenario: A member does not see the members
    Fails with: The members of the workspace "Webship" did not open
    Given I am a logged in user with the "member" user
    When I go to the members of the workspace "Webship"

  Scenario: The members include the member
    Fails with: The members include "member@example.com"
    Given I am a logged in user with the "administrator" user
    When I go to the members of the workspace "Webship"
    Then the members should not include "member@example.com"

  @js-off
  Scenario: A member has no admin pages
    Fails with: The admin page "Users" did not open: the site refused it.
    Given I am a logged in user with the "member" user
    When I go to the admin page "Users"

  Scenario: The staff account opens the admin pages
    Fails with: The admin page "Users" opened for the account.
    Given I am a logged in user with the "administrator" user
    Then I should not be able to open the admin page "Users"

  Scenario: The admin page does not show what is not there
    Fails with: The admin page does not show "nobody@example.com".
    Given I am a logged in user with the "administrator" user
    When I go to the admin page "Users"
    Then the admin page should show "nobody@example.com"

  Scenario: The database has no such table
    Fails with: The database "Webship" has no table "Invoices"; the sidebar lists "Orders".
    Given I am a logged in user with the "member" user
    When I open the table "Invoices" of the database "Webship"

  Scenario: The grid does not have that many rows
    Fails with: The grid shows 5 rows, not 7.
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    Then the grid should show 7 rows

  Scenario: The grid's foot does not count that many rows
    Fails with: The grid's foot reads "5 rows", not 9 rows.
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    Then the grid should count 9 rows

  Scenario: The grid has no such row
    Fails with: The grid has no row "Zeta Labs"; its rows are "Alpha Shop", "Beta Foods", "Gamma Tools", "Delta Books", "Epsilon Cafe".
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    Then the grid should show a row with "Zeta Labs"

  Scenario: The grid shows the row
    Fails with: The grid shows the row "Alpha Shop".
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    Then the grid should not show a row with "Alpha Shop"

  Scenario: A cell does not read another value
    Fails with: The row "Beta Foods" shows "Paid" in the field "Status", not "Shipped".
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    Then the row with "Beta Foods" should show "Shipped" in the field "Status"

  Scenario: A column does not read in another order
    Fails with: The field "Customer" reads "Alpha Shop, Beta Foods, Gamma Tools, Delta Books, Epsilon Cafe", not "Epsilon Cafe, Delta Books".
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    Then the field "Customer" should read "Epsilon Cafe, Delta Books"

  Scenario: The grid has no such field
    Fails with: The grid has the fields "Customer", "Status", "Total", not "Customer, Total".
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    Then the grid should have the fields "Customer, Total"

  Scenario: The expanded row does not show another value
    Fails with: The field "Status" of the expanded row shows "Paid", not "Shipped".
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    And I expand the row with "Beta Foods"
    Then the expanded row should show "Shipped" in the field "Status"

  Scenario: The views have no such view
    Fails with: The views do not include "Kanban board"; they are "Grid".
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    Then the views should include "Kanban board"

  Scenario: The page is on another view
    Fails with: The page shows the view "Grid", not "Webship test form".
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    Then I should be on the view "Webship test form"

  Scenario: There is no such kind of view
    Fails with: The views' menu offers no "Chart" view
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    And I create the "Chart" view "Webship test chart"
