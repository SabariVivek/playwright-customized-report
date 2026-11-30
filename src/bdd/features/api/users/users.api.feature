@Regression
Feature: Users API
  Read users on the demo REST API.

  Background:
    Given the API client is ready

  @Smoke @TC-1101
  Scenario: List every user
    When the client sends a GET request to "USERS"
    Then response status code should be 200
    And response body should be a list of 10 items
    And response body field "0.username" should be "Bret"

  @TC-1102
  Scenario Outline: Read user <id>
    When the client sends a GET request to "/users/<id>"
    Then response status code should be 200
    And verify response schema for "user" API
    And response body field "username" should be "<username>"
    And response body field "address.city" should be "<city>"

    Examples:
      | id | username  | city          |
      | 1  | Bret      | Gwenborough   |
      | 2  | Antonette | Wisokyburgh   |
      | 3  | Samantha  | McKenziehaven |

  @TC-1103 @NoAuth
  Scenario: Reading users needs no token on the demo API
    When the client sends a GET request to "USERS"
    Then response status code should be 200
