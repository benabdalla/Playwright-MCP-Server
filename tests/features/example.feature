Feature: Login test
  Scenario: Successful login
    Given I am on the login page "https://www.pinterest.com/ideas/login-page/958718442849/"
    When I fill "Admin" into "email"
    And I fill "admin123" into "password"
    And I click the "se connecter" button
    Then I should see text "Tableau de bord"
