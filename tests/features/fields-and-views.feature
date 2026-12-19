@fields-and-views
Feature: Fields and views of a table
  As a person who shapes a database
  I want to add and delete fields and views
  So that the table holds and shows what we need

  Scenario: A field is added and deleted
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    And I add the field "Webship test notes" of the kind "Single line text"
    Then the grid should have the field "Webship test notes"
    When I set the field "Webship test notes" of the row with "Alpha Shop" to "Webship test note"
    Then the row with "Alpha Shop" should show "Webship test note" in the field "Webship test notes"
    When I delete the field "Webship test notes"
    Then the grid should not have the field "Webship test notes"
    And the grid should have the fields "Customer, Status, Total"

  Scenario: A view is created, opened and deleted
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    And I create the "Grid" view "Webship test grid"
    Then I should be on the view "Webship test grid"
    And the grid should show 5 rows
    And the views should include "Webship test grid"
    When I switch to the view "Grid"
    Then I should be on the view "Grid"
    When I delete the view "Webship test grid"
    Then the views should not include "Webship test grid"

  Scenario: A form view
    Given I am a logged in user with the "administrator" user
    When I open the table "Orders" of the database "Webship"
    And I create the "Form" view "Webship test form"
    Then I should be on the view "Webship test form"
    When I switch to the view "Grid"
    And I delete the view "Webship test form"
    Then the views should not include "Webship test form"
