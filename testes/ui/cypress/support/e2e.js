// Arquivo principal de suporte do Cypress — SME SIGLA ALVO

// Relatório Allure (usado no Jenkins)
import '@shelex/cypress-allure-plugin'

// Relatório consolidado (Mochawesome, local)
import 'cypress-mochawesome-reporter/register'

// Comandos principais
import './commands'

// Plugin XPath
import 'cypress-xpath'

// Exibe request/response das chamadas de API (cy.api) na tela do runner
import 'cypress-plugin-api'

// Comandos de API SIGLA
import './api/commands'
import './api/commands_concurso'
import './api/commands_escolha'
import './api/commands_importa'

// Cypress Cloud (Sorry-Cypress) — envia o resultado de cada teste ao
// dashboard. Só quando roda via "cypress-cloud run" (currents_marker no env):
// em "cypress run" as tasks currents:* não existem e o cy.task falharia.
if (Cypress.env('currents_marker')) {
  require('cypress-cloud/support')
}

// Ignorar erros não capturados de terceiros
Cypress.on('uncaught:exception', () => false)

// Before hook global
beforeEach(() => {
  cy.viewport(1920, 1080)
})
