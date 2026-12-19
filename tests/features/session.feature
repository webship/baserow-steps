@session
Feature: Signing in and out
  As a person with an account on the site
  I want to sign in, see who I am and sign out
  So that I work with the rights of my account

  Scenario: A member signs in and out
    Given I am not logged in
    When I log in with the "member" user
    Then I should be logged in as "member"
    And I should not see the sign-in form
    When I sign out
    Then I should not be logged in
    And I should see the sign-in form

  Scenario: A wrong password is refused
    When I log in as "member@example.com" with the password "not-the-right-one"
    Then the login should be refused with "The provided e-mail address or password is incorrect."
    And I should not be logged in
    And I should see the sign-in form

  Scenario: An address that is not an email address is refused
    When I log in as "member" with the password "whatever-it-is"
    Then the login should be refused with "Please enter a valid e-mail address."
    And I should not be logged in

  Scenario: The page follows the account when another one logs in
    Given I am a logged in user with the "member" user
    Then I should be logged in as "member"
    Given I am a logged in user with the "administrator" user
    Then I should be logged in as "administrator"
