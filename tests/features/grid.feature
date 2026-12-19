@grid
Feature: A table's grid
  As a person who works with the data of a database
  I want to find, sort and narrow the rows of a table
  So that I see what I need

  Scenario: The grid lists the orders
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    Then I should be on the view "Grid"
    And the grid should have the fields "Customer, Status, Total"
    And the grid should show 5 rows
    And the grid should count 5 rows
    And the grid should show a row with "Beta Foods"
    And the row with "Beta Foods" should show "Paid" in the field "Status"
    And the row with "Gamma Tools" should show "300" in the field "Total"
    And the field "Customer" should read "Alpha Shop, Beta Foods, Gamma Tools, Delta Books, Epsilon Cafe"

  Scenario: The search narrows the grid
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    And I search the grid for "Gamma"
    Then the grid should show 1 row
    And the grid should show a row with "Gamma Tools"
    And the grid should not show a row with "Alpha Shop"
    When I search the grid for ""
    Then the grid should show 5 rows

  Scenario: A filter narrows the grid
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    And I filter the grid where "Customer" contains "Beta"
    Then the grid should show 1 row
    And the grid should count 1 row
    And the grid should show a row with "Beta Foods"
    When I remove the filters of the grid
    Then the grid should show 5 rows

  Scenario: A filter on a number
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    And I filter the grid where "Total" is "higher than" "100"
    Then the grid should show 3 rows
    And the grid should not show a row with "Beta Foods"

  Scenario: A sort orders the grid
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    And I sort the grid by "Total" ascending
    Then the field "Total" should read "45, 80, 120, 150, 300"
    When I sort the grid by "Total" descending
    Then the field "Customer" should read "Gamma Tools, Epsilon Cafe, Alpha Shop, Beta Foods, Delta Books"
    When I remove the sorts of the grid
    Then the field "Customer" should read "Alpha Shop, Beta Foods, Gamma Tools, Delta Books, Epsilon Cafe"

  Scenario: A hidden field shows no column
    Given I am a logged in user with the "member" user
    When I open the table "Orders" of the database "Webship"
    And I hide the field "Total"
    Then the grid should not have the field "Total"
    And the grid should have the fields "Customer, Status"
