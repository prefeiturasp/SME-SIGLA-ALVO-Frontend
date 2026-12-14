/// <reference types="cypress" />

import { After } from '@badeball/cypress-cucumber-preprocessor'

// Limpeza da massa criada pelos cenários de API no ms-processos-concursos.
//
// Todo step que cria concurso ou autorização publicada registra o UUID aqui,
// e o After abaixo exclui tudo ao fim de cada cenário @api, inclusive quando
// o cenário falha no meio. Sem isso, cada execução deixava registros na QA:
// em 10/12/2026 havia 44 autorizações de teste (4400 vagas) somadas no cargo
// DIRETOR DE ESCOLA, inflando a tela de Extração de Dados.
//
// Fica de fora, de propósito, o processo de convocação "Processo de Teste
// Automacao" (ms-processos-convocacao): ele é a massa usada pelos cenários de
// UI de gerenciar_convocacao.feature.

const ROTAS = {
  concurso: '/concursos/',
  autorizacao: '/autorizacoes-publicadas/',
}

// A exclusão de concurso pode depender das autorizações já terem saído;
// por isso as autorizações são excluídas primeiro.
const ORDEM_DE_EXCLUSAO = ['autorizacao', 'concurso']

let registrados = []

const urlDoRegistro = ({ tipo, uuid }) => {
  const baseUrl = Cypress.env('CONCURSO_BASE_URL') || 'https://qa-api-sigla.sme.prefeitura.sp.gov.br'
  return `${baseUrl}/ms-processos-concursos/api/v1${ROTAS[tipo]}${uuid}/`
}

export const registrarParaExclusao = (tipo, uuid) => {
  if (!ROTAS[tipo]) {
    throw new Error(`Tipo de registro desconhecido para limpeza: ${tipo}`)
  }
  if (uuid && !registrados.some((r) => r.uuid === uuid)) {
    registrados.push({ tipo, uuid })
  }
}

// Usado quando o próprio cenário exclui o registro (ex.: cenários de DELETE),
// para o After não tentar excluir de novo.
export const removerDoRegistro = (uuid) => {
  registrados = registrados.filter((r) => r.uuid !== uuid)
}

After({ tags: '@api' }, () => {
  const pendentes = registrados
  registrados = []
  ORDEM_DE_EXCLUSAO.forEach((tipo) => {
    pendentes
      .filter((r) => r.tipo === tipo)
      .forEach((registro) => {
        cy.concurso_delete(urlDoRegistro(registro)).then((res) => {
          // 404 = já não existe (excluído pelo próprio cenário). Outros status
          // não falham o cenário, que já terminou; ficam visíveis no log.
          if (![204, 404].includes(res.status)) {
            Cypress.log({
              name: 'Limpeza API',
              message: `Não excluiu ${registro.tipo} ${registro.uuid}: HTTP ${res.status}`,
            })
          }
        })
      })
  })
})
