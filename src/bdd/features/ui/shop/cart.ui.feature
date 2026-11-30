@Regression
Feature: Shopping cart and checkout
  Starts signed in from the session globalSetup saved.

  Background:
    Given the user is on the product list

  @Smoke @TC-2101
  Scenario: Add a product to the cart
    When the user adds "Sauce Labs Backpack" to the cart
    Then the cart badge shows 1

  @TC-2102
  Scenario: Remove a product from the cart
    When the user adds "Sauce Labs Backpack" to the cart
    And the user adds "Sauce Labs Bike Light" to the cart
    And the user removes "Sauce Labs Backpack" from the cart
    Then the cart badge shows 1
    When the user opens the cart
    Then the cart lists:
      | Sauce Labs Bike Light |

  @TC-2103
  Scenario: Sort products by price
    When the user sorts the products by "Price (low to high)"
    Then the product prices are in ascending order
    And the first product is "Sauce Labs Onesie"

  @Smoke @TC-2104 @timeout:120_000
  Scenario: Check out two products
    When the user adds "Sauce Labs Backpack" to the cart
    And the user adds "Sauce Labs Onesie" to the cart
    And the user opens the cart
    And the user checks out with:
      | first name  | Jane  |
      | postal code | 10001 |
    Then the item total is 37.98
    When the user finishes the order
    Then the confirmation "Thank you for your order!" is shown
