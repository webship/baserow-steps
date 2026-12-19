@rows
Feature: Rows of a table
  As a person who works with the data of a database
  I want to add, change, expand and delete rows
  So that the data stays right

  Scenario: A row's details in the expanded row
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    And I expand the row with "Beta Foods"
    Then the expanded row should show "Beta Foods" in the field "Customer"
    And the expanded row should show "Paid" in the field "Status"
    And the expanded row should show "80" in the field "Total"
    When I close the expanded row
    Then the grid should show 5 rows

  Scenario: A row is added, changed and deleted
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    And I add a row named "Webship test order"
    Then the grid should show 6 rows
    And the grid should count 6 rows
    When I set the field "Total" of the row with "Webship test order" to "99"
    Then the row with "Webship test order" should show "99" in the field "Total"
    When I expand the row with "Webship test order"
    And I choose "Paid" in the field "Status" of the expanded row
    And I fill in the field "Total" of the expanded row with "120"
    And I close the expanded row
    Then the row with "Webship test order" should show "Paid" in the field "Status"
    And the row with "Webship test order" should show "120" in the field "Total"
    When I delete the row with "Webship test order"
    Then the grid should not show a row with "Webship test order"
    And the grid should show 5 rows
