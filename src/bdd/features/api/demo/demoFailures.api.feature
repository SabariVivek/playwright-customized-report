@DemoFailure
Feature: Demo failures (API)
  Fails on purpose, to show how the report presents failures. Excluded from npm test; run with npm run test:demo.

  Background:
    Given the API client is ready

  @TC-1901 @Bug-2001
  Scenario: A known bug - wrong status expected for a read
    When the client sends a GET request to "POST_BY_ID"
    Then response status code should be 201

  @TC-1902
  Scenario: A schema mismatch
    When the client sends a GET request to "USERS"
    Then verify response schema for "post" API
