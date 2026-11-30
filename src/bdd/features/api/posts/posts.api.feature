@Regression
Feature: Posts API
  Create, read, update and delete posts on the demo REST API.

  Background:
    Given the API client is ready

  @Smoke @TC-1001
  Scenario: List every post
    When the client sends a GET request to "POSTS"
    Then response status code should be 200
    And response message should be "Success"
    And response body should be a list of 100 items
    And verify response schema for "postList" API
    And response time should be under 5000 ms

  @Smoke @TC-1002
  Scenario: Read a single post
    When the client sends a GET request to "POST_BY_ID"
    Then response status code should be 200
    And verify response schema for "post" API
    And response body field "id" should be "1"
    And response body field "userId" should be "1"

  @TC-1003
  Scenario: Create a post with generated dummy data
    When the client sends a POST request to "POSTS" with request body "createPost"
    Then response status code should be 201
    And response status text should be "Created"
    And response body should echo the request body
    And response body field "id" should be "101"

  @TC-1004
  Scenario: Update a post
    When the client sends a PUT request to "POST_BY_ID" with request body "updatePost"
    Then response status code should be 200
    And response body should echo the request body

  @TC-1005
  Scenario: Delete a post
    When the client sends a DELETE request to "POST_BY_ID"
    Then response status code should be 200
    And response body should be empty

  @TC-1006
  Scenario: A post that does not exist answers 404
    When the client sends a GET request to "POST_NOT_FOUND"
    Then response status code should be 404
    And response message should be "Not Found"

  @TC-1007 @TC-1008
  Scenario: A created post gets an id and existing posts keep their comments
    Given a new post is created
    Then the created post should have a new id
    And post 1 should have 5 comments, each linked back to it

  @TC-1009 @Skip
  Scenario: Page through posts with a cursor (not supported by the demo API)
    When the client sends a GET request to "/posts?cursor=abc"
    Then response status code should be 200
