@DB @Regression
Feature: Database checks
  Postgres assertions. Skipped unless DB_HOST is set in .env.

  @TC-1201
  Scenario: The database answers with its server details
    When the database server info is queried
    Then the row should have a value in "version"
    And the row should have a value in "database_name"

  @TC-1202
  Scenario: A parameterised query binds its value
    When the database echoes "hello from playwright"
    Then the row column "echoed" should be "hello from playwright"
