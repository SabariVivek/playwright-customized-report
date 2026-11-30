@Regression @NoSession
Feature: Login
  Sign-in form of the demo shop. These scenarios start signed out.

  Background:
    Given the user is on the login page

  @Smoke @TC-2001
  Scenario: A standard user signs in
    When the user signs in with the configured credentials
    Then the product list is shown

  @TC-2002
  Scenario: A locked-out user is refused
    When the user signs in as "locked_out_user" with password "secret_sauce"
    Then the login error "Epic sadface: Sorry, this user has been locked out." is shown

  @TC-2003
  Scenario Outline: Invalid sign-in shows "<error>"
    When the user signs in as "<username>" with password "<password>"
    Then the login error "<error>" is shown

    Examples:
      | username      | password     | error                                                                     |
      |               | secret_sauce | Epic sadface: Username is required                                        |
      | standard_user |              | Epic sadface: Password is required                                        |
      | standard_user | wrong_pass   | Epic sadface: Username and password do not match any user in this service |
