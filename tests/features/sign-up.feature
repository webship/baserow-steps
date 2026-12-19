@sign-up
Feature: The sign-up form's refusals
  As a visitor
  I want the sign-up form to tell me what is wrong
  So that I can correct it

  A suite never completes a sign-up: these scenarios send only what the form refuses.

  Scenario: A taken email address is refused
    When I go to the sign-up form
    And I sign up as "member@example.com" named "Someone" with the password "another-one-1"
    Then the sign-up should be refused with "A user with the provided e-mail address already exists."
    And I should not be logged in

  Scenario: A short password and an empty name are refused
    When I go to the sign-up form
    And I sign up as "someone@example.com" named "" with the password "short"
    Then the sign-up should be refused with "A minimum of 8 characters is required here."
    And the sign-up should be refused with "A minimum of 2 and a maximum of 60 characters is allowed here."
    And I should not be logged in
