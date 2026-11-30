@DemoFailure
Feature: Demo failures (UI)
  Fails on purpose, to show screenshots, video and traces in the report. Run with npm run test:demo.

  @TC-2901
  Scenario: A product that does not exist
    Given the user is on the product list
    When the user adds "Sauce Labs Teleporter" to the cart
    Then the cart badge shows 1

  @TC-2902 @ManualCheck
  Scenario: A wrong expected confirmation
    Given the user is on the product list
    When the user adds "Sauce Labs Backpack" to the cart
    And the user opens the cart
    And the user checks out with:
      | first name | Jane |
    And the user finishes the order
    Then the confirmation "Order placed!" is shown
