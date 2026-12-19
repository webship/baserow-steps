@workspaces
Feature: Workspaces, members and the admin pages
  As a person with an account on the site
  I want to see the workspaces I belong to and what my role lets me open
  So that I work where I am allowed to

  Scenario: A member sees the workspace and its database
    Given I am a logged in user with the "member" user
    When I go to the workspaces
    Then the workspaces should include "Webship"
    And my role in the workspace "Webship" should be "Member"
    And the workspace "Webship" should list the database "Webship"

  Scenario: An account in no workspace sees none
    Given I am a logged in user with the "non_member" user
    When I go to the workspaces
    Then the workspaces should not include "Webship"

  Scenario: The admin of a workspace sees its members
    Given I am a logged in user with the "administrator" user
    When I go to the workspaces
    Then my role in the workspace "Webship" should be "Admin"
    When I go to the members of the workspace "Webship"
    Then the members should include "member@example.com" with the role "Member"
    And the members should include "administrator@example.com" with the role "Admin"
    And the members should not include "non_member@example.com"

  Scenario: A member does not see the members
    Given I am a logged in user with the "member" user
    Then I should not be able to see the members of the workspace "Webship"

  Scenario: The staff account opens the admin pages
    Given I am a logged in user with the "administrator" user
    When I go to the admin page "Users"
    Then the admin page should show "member@example.com"
    And the admin page should show "non_member@example.com"
    When I go to the admin page "Workspaces"
    Then the admin page should show "Webship"
    When I go to the admin page "Settings"
    Then the admin page should show "3.0"

  # The refused page logs its 403 answer and the app's own error in the console: not a fault of the page.
  @js-off
  Scenario: Another account cannot open the admin pages
    Given I am a logged in user with the "member" user
    Then I should not be able to open the admin page "Users"
    And I should not be able to open the admin page "Settings"
