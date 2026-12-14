/// <reference types="cypress" />

import { Given, When, Then } from '@badeball/cypress-cucumber-preprocessor'
import { registrarParaExclusao, removerDoRegistro } from './limpeza_massa_api'

// Steps de api_sigla.feature (cobertura complementar dos microsserviços).
// Organizados por microsserviço. Todo registro criado aqui é passado a
// registrarParaExclusao e excluído ao fim do cenário (inclusive quando ele
// falha no meio) pelo After de limpeza_massa_api.js.

const CARGO_DIRETOR_UUID = '7c74d239-bdf4-4d83-a457-7cfb3920c34c'

const concursosUrl = (path = '') => {
  const baseUrl = Cypress.env('CONCURSO_BASE_URL') || 'https://qa-api-sigla.sme.prefeitura.sp.gov.br'
  return `${baseUrl}/ms-processos-concursos/api/v1${path}`
}

// numero_processo e codigo são únicos no backend; o sufixo aleatório evita
// colisão entre cenários que rodam no mesmo milissegundo.
const identificadorUnico = () => (Date.now() % 1000000) * 10 + Math.floor(Math.random() * 10)

const payloadConcurso = (sobrescrever = {}) => {
  const unico = identificadorUnico()
  return {
    nome: `CONCURSO TESTE AUTOMACAO ${unico}`,
    cargos_ids: [CARGO_DIRETOR_UUID],
    numero_processo: String(unico),
    codigo: unico,
    ...sobrescrever,
  }
}

// Valores da tabela chegam como texto; números e booleanos são convertidos
// para o tipo JSON correspondente, o resto segue como string.
const valorDaTabela = (valor) => {
  try {
    return JSON.parse(valor)
  } catch (e) {
    return valor
  }
}

const tabelaParaObjeto = (dataTable) =>
  Object.fromEntries(dataTable.rawTable.slice(1).map(([campo, valor]) => [campo, valorDaTabela(valor)]))

const registrosDaResposta = (body) => (Array.isArray(body) ? body : body.results || [])

const normalizarParaOrdenacao = (texto) =>
  String(texto)
    .normalize('NFD')
    .replace(/[^0-9A-Za-z]/g, '')
    .toLowerCase()

const criarConcurso = (payload) =>
  cy.concurso_post(concursosUrl('/concursos/'), payload).then((res) => {
    if (res.status === 201 && res.body.uuid) {
      registrarParaExclusao('concurso', res.body.uuid)
    }
    return res
  })

const criarAutorizacao = (payload) =>
  cy.concurso_post(concursosUrl('/autorizacoes-publicadas/'), payload).then((res) => {
    if (res.status === 201 && res.body.uuid) {
      registrarParaExclusao('autorizacao', res.body.uuid)
      cy.wrap(res.body.uuid).as('autorizacaoUuid')
    }
    cy.wrap(res).as('response')
  })

// Contexto

Given('que as APIs do SIGLA estão acessíveis', () => {
  const baseUrl = Cypress.env('CONCURSO_BASE_URL') || 'https://qa-api-sigla.sme.prefeitura.sp.gov.br'
  Cypress.log({ name: 'SIGLA API', message: `Base URL: ${baseUrl} — sem autenticação` })
})

// ms-processos-concursos: concurso

Given('que tenho um concurso CONCURSO de teste criado', () => {
  criarConcurso(payloadConcurso()).then((res) => {
    expect(res.status, 'Setup: criar concurso deve retornar 201').to.eq(201)
    cy.wrap(res.body.uuid).as('concursoUuid')
    cy.wrap(res.body).as('concursoCriado')
    cy.wrap(res).as('response')
  })
})

When('eu atualizo parcialmente o concurso CONCURSO criado com:', (dataTable) => {
  cy.get('@concursoUuid').then((uuid) => {
    cy.concurso_patch(concursosUrl(`/concursos/${uuid}/`), tabelaParaObjeto(dataTable)).then((res) => {
      cy.wrap(res).as('response')
    })
  })
})

When('eu atualizo o concurso CONCURSO criado via PUT com o nome {string}', (nome) => {
  cy.get('@concursoCriado').then((concurso) => {
    const payload = {
      nome,
      cargos_ids: concurso.cargos.map((c) => c.uuid),
      numero_processo: concurso.numero_processo,
      codigo: concurso.codigo,
    }
    cy.concurso_put(concursosUrl(`/concursos/${concurso.uuid}/`), payload).then((res) => {
      cy.wrap(res).as('response')
    })
  })
})

When('eu atualizo o concurso CONCURSO criado via PUT com body vazio', () => {
  cy.get('@concursoUuid').then((uuid) => {
    cy.concurso_put(concursosUrl(`/concursos/${uuid}/`), {}).then((res) => {
      cy.wrap(res).as('response')
    })
  })
})

When('eu atualizo a situação do concurso CONCURSO criado para {string}', (situacao) => {
  cy.get('@concursoUuid').then((uuid) => {
    cy.concurso_patch(concursosUrl(`/concursos/${uuid}/atualizar-situacao/`), { situacao }).then((res) => {
      cy.wrap(res).as('response')
    })
  })
})

When('eu atualizo a situação do concurso CONCURSO criado sem informar a situação', () => {
  cy.get('@concursoUuid').then((uuid) => {
    cy.concurso_patch(concursosUrl(`/concursos/${uuid}/atualizar-situacao/`), {}).then((res) => {
      cy.wrap(res).as('response')
    })
  })
})

When('eu excluo o concurso CONCURSO criado', () => {
  cy.get('@concursoUuid').then((uuid) => {
    cy.concurso_delete(concursosUrl(`/concursos/${uuid}/`)).then((res) => {
      cy.wrap(res).as('response')
      if (res.status === 204) {
        removerDoRegistro(uuid)
      }
    })
  })
})

When('eu crio um concurso CONCURSO com o mesmo número de processo do concurso criado', () => {
  cy.get('@concursoCriado').then((concurso) => {
    const payload = payloadConcurso({ numero_processo: concurso.numero_processo })
    criarConcurso(payload).then((res) => {
      cy.wrap(res).as('response')
    })
  })
})

When('eu crio um concurso CONCURSO sem número de processo', () => {
  const { numero_processo, ...payload } = payloadConcurso()
  criarConcurso(payload).then((res) => {
    cy.wrap(res).as('response')
  })
})

When('eu faço uma requisição CONCURSO de método {string} para {string}', (method, url) => {
  cy.concurso_request(method, url).then((res) => {
    cy.wrap(res).as('response')
  })
})

Then('ao consultar o concurso CONCURSO criado o campo {string} deve ser {string}', (campo, valor) => {
  cy.get('@concursoUuid').then((uuid) => {
    cy.concurso_get(concursosUrl(`/concursos/${uuid}/`)).then((res) => {
      expect(res.status).to.eq(200)
      expect(String(res.body[campo]), `Campo "${campo}" persistido`).to.eq(valor)
    })
  })
})

Then('o campo atualizado_em do concurso CONCURSO deve ser posterior ao da criação', () => {
  cy.get('@concursoCriado').then((criado) => {
    cy.get('@response').then((res) => {
      expect(res.body.criado_em, 'criado_em não deve mudar').to.eq(criado.criado_em)
      expect(new Date(res.body.atualizado_em).getTime()).to.be.greaterThan(new Date(criado.atualizado_em).getTime())
    })
  })
})

Then('o concurso CONCURSO criado não deve mais existir', () => {
  cy.get('@concursoUuid').then((uuid) => {
    cy.concurso_get(concursosUrl(`/concursos/${uuid}/`)).then((res) => {
      expect(res.status).to.eq(404)
    })
  })
})

Then('o concurso CONCURSO criado deve ser localizado pelo filtro {string}', (filtro) => {
  cy.get('@concursoUuid').then((uuid) => {
    cy.concurso_get(concursosUrl(`/concursos/${uuid}/`)).then((atual) => {
      const valor = encodeURIComponent(atual.body[filtro])
      cy.concurso_get(concursosUrl(`/concursos/?${filtro}=${valor}`)).then((res) => {
        expect(res.status).to.eq(200)
        const encontrado = res.body.results.some((c) => c.uuid === uuid)
        expect(encontrado, `Concurso ${uuid} deve aparecer ao filtrar por ${filtro}`).to.be.true
      })
    })
  })
})

Then('o concurso CONCURSO criado deve ser localizado pela situação {string}', (situacao) => {
  cy.get('@concursoCriado').then((concurso) => {
    const url = concursosUrl(`/concursos/?situacao=${situacao}&numero_processo=${concurso.numero_processo}`)
    cy.concurso_get(url).then((res) => {
      expect(res.status).to.eq(200)
      const encontrado = res.body.results.some((c) => c.uuid === concurso.uuid)
      expect(encontrado, `Concurso ${concurso.uuid} deve aparecer com situação ${situacao}`).to.be.true
    })
  })
})

// ms-processos-concursos: autorização publicada

Given('que tenho uma autorização CONCURSO de teste criada', () => {
  const payload = {
    cargo: CARGO_DIRETOR_UUID,
    autorizacoes: 100,
    data_autorizacao: '2026-06-01',
    observacao: 'Autorização criada por teste automatizado',
  }
  cy.concurso_post(concursosUrl('/autorizacoes-publicadas/'), payload).then((res) => {
    expect(res.status, 'Setup: criar autorização deve retornar 201').to.eq(201)
    registrarParaExclusao('autorizacao', res.body.uuid)
    cy.wrap(res.body.uuid).as('autorizacaoUuid')
    cy.wrap(res.body).as('autorizacaoCriada')
  })
})

When('eu atualizo parcialmente a autorização CONCURSO criada com:', (dataTable) => {
  cy.get('@autorizacaoUuid').then((uuid) => {
    cy.concurso_patch(concursosUrl(`/autorizacoes-publicadas/${uuid}/`), tabelaParaObjeto(dataTable)).then((res) => {
      cy.wrap(res).as('response')
    })
  })
})

When('eu atualizo a autorização CONCURSO criada via PUT com:', (dataTable) => {
  cy.get('@autorizacaoCriada').then((autorizacao) => {
    const payload = { cargo: autorizacao.cargo, ...tabelaParaObjeto(dataTable) }
    cy.concurso_put(concursosUrl(`/autorizacoes-publicadas/${autorizacao.uuid}/`), payload).then((res) => {
      cy.wrap(res).as('response')
    })
  })
})

When('eu excluo a autorização CONCURSO criada', () => {
  cy.get('@autorizacaoUuid').then((uuid) => {
    cy.concurso_delete(concursosUrl(`/autorizacoes-publicadas/${uuid}/`)).then((res) => {
      cy.wrap(res).as('response')
      if (res.status === 204) {
        removerDoRegistro(uuid)
      }
    })
  })
})

When('eu crio uma autorização CONCURSO sem cargo', () => {
  criarAutorizacao({ autorizacoes: 10, data_autorizacao: '2026-06-01' })
})

When('eu crio uma autorização CONCURSO de {int} para o cargo DIRETOR DE ESCOLA com data {string}', (quantidade, data) => {
  criarAutorizacao({
    cargo: CARGO_DIRETOR_UUID,
    autorizacoes: quantidade,
    data_autorizacao: data,
    observacao: 'Autorização criada por teste automatizado (extração de dados)',
  })
})

When('eu crio uma autorização CONCURSO de {int} para o cargo DIRETOR DE ESCOLA sem data', (quantidade) => {
  criarAutorizacao({
    cargo: CARGO_DIRETOR_UUID,
    autorizacoes: quantidade,
    data_autorizacao: null,
    observacao: 'Autorização sem data criada por teste automatizado (extração de dados)',
  })
})

Then('ao consultar a autorização CONCURSO criada o campo {string} deve ser {string}', (campo, valor) => {
  cy.get('@autorizacaoUuid').then((uuid) => {
    cy.concurso_get(concursosUrl(`/autorizacoes-publicadas/${uuid}/`)).then((res) => {
      expect(res.status).to.eq(200)
      expect(String(res.body[campo]), `Campo "${campo}" persistido`).to.eq(valor)
    })
  })
})

Then('a autorização CONCURSO criada não deve mais existir', () => {
  cy.get('@autorizacaoUuid').then((uuid) => {
    cy.concurso_get(concursosUrl(`/autorizacoes-publicadas/${uuid}/`)).then((res) => {
      expect(res.status).to.eq(404)
    })
  })
})

// ms-processos-concursos: extração de dados
//
// POST /extracao-dados/ é a consulta da tela "Extração de Dados": soma as
// autorizações publicadas com data e devolve o total geral e o total por
// cargo. Não grava nada. Com `anos`, a resposta vem separada por ano; com
// `concurso_uuid`, só entram os cargos do concurso. Os cenários que criam
// autorização comparam com os totais registrados antes, para não depender da
// massa existente na QA.

const extrairDados = (filtros) => cy.concurso_post(concursosUrl('/extracao-dados/'), filtros)

// Recorte = { ano, concursoUuid }, ambos opcionais. Devolve o total geral e o
// total do cargo DIRETOR DE ESCOLA (0 quando o cargo não aparece).
const consultarTotais = ({ ano, concursoUuid } = {}) => {
  const filtros = {}
  if (ano) filtros.anos = [ano]
  if (concursoUuid) filtros.concurso_uuid = concursoUuid
  return extrairDados(filtros).then((res) => {
    expect(res.status, 'Extração de dados deve responder 200').to.eq(200)
    const dados = ano ? res.body[String(ano)] : res.body
    const cargoDiretor = dados.cargos.find((c) => c.uuid === CARGO_DIRETOR_UUID)
    return {
      total: dados['autorizacoes-publicadas'],
      diretor: cargoDiretor ? cargoDiretor.autorizacoes : 0,
      cargoDiretor,
    }
  })
}

const aliasDoRecorte = ({ ano, concursoUuid }) => `extracao_${concursoUuid ? 'concurso' : 'geral'}_${ano || 'todos'}`

const registrarTotais = (recorte) =>
  consultarTotais(recorte).then((totais) => {
    cy.wrap(totais).as(aliasDoRecorte(recorte))
  })

const conferirVariacao = (recorte, variacao) =>
  cy.get(`@${aliasDoRecorte(recorte)}`).then((antes) => {
    consultarTotais(recorte).then((depois) => {
      expect(depois.total, 'Total geral da extração').to.eq(antes.total + variacao)
      expect(depois.diretor, 'Total do cargo DIRETOR DE ESCOLA na extração').to.eq(antes.diretor + variacao)
    })
  })

const totalDoDiretorNoResumo = () =>
  cy.concurso_get(concursosUrl('/cargos/autorizacoes-publicadas/')).then((res) => {
    expect(res.status, 'Resumo de autorizações por cargo deve responder 200').to.eq(200)
    const cargo = res.body.find((c) => c.uuid === CARGO_DIRETOR_UUID)
    expect(cargo, 'Cargo DIRETOR DE ESCOLA no resumo por cargo').to.exist
    return cargo.autorizacoes
  })

Given('que tenho um concurso CONCURSO de teste criado com um cargo diferente de DIRETOR DE ESCOLA', () => {
  cy.concurso_get(concursosUrl('/cargos/')).then((res) => {
    expect(res.status, 'Setup: listar cargos deve retornar 200').to.eq(200)
    const outroCargo = registrosDaResposta(res.body).find((c) => c.uuid !== CARGO_DIRETOR_UUID)
    expect(outroCargo, 'Setup: deve existir um cargo além de DIRETOR DE ESCOLA').to.exist
    criarConcurso(payloadConcurso({ cargos_ids: [outroCargo.uuid] })).then((criado) => {
      expect(criado.status, 'Setup: criar concurso deve retornar 201').to.eq(201)
      cy.wrap(criado.body.uuid).as('concursoUuid')
      cy.wrap(criado.body).as('concursoCriado')
    })
  })
})

Given('que registro os totais da extração de dados CONCURSO do ano {int}', (ano) => {
  registrarTotais({ ano })
})

Given('que registro os totais da extração de dados CONCURSO do concurso criado no ano {int}', (ano) => {
  cy.get('@concursoUuid').then((concursoUuid) => registrarTotais({ ano, concursoUuid }))
})

Given('que registro os totais da extração de dados CONCURSO sem filtro de ano', () => {
  registrarTotais({})
})

Given('que registro o total de autorizações do cargo DIRETOR DE ESCOLA no resumo por cargo', () => {
  totalDoDiretorNoResumo().then((total) => {
    cy.wrap(total).as('resumoDiretor')
  })
})

When('eu consulto a extração de dados CONCURSO com os filtros {string}', (filtros) => {
  extrairDados(JSON.parse(filtros)).then((res) => {
    cy.wrap(res).as('response')
  })
})

Then('os totais da extração de dados CONCURSO do ano {int} devem ter aumentado {int}', (ano, quantidade) => {
  conferirVariacao({ ano }, quantidade)
})

Then('os totais da extração de dados CONCURSO do ano {int} devem ter voltado aos registrados', (ano) => {
  conferirVariacao({ ano }, 0)
})

Then('os totais da extração de dados CONCURSO do concurso criado no ano {int} não devem ter mudado', (ano) => {
  cy.get('@concursoUuid').then((concursoUuid) => conferirVariacao({ ano, concursoUuid }, 0))
})

Then('os totais da extração de dados CONCURSO sem filtro de ano não devem ter mudado', () => {
  conferirVariacao({}, 0)
})

Then('na extração de dados CONCURSO do ano {int} o cargo DIRETOR DE ESCOLA deve ter a data {string}', (ano, data) => {
  consultarTotais({ ano }).then(({ cargoDiretor }) => {
    expect(cargoDiretor, `Cargo DIRETOR DE ESCOLA na extração de ${ano}`).to.exist
    expect(cargoDiretor.data_autorizacao, 'Data da autorização mais recente do cargo').to.eq(data)
  })
})

Then('a extração de dados CONCURSO do concurso criado no ano {int} não deve conter o cargo DIRETOR DE ESCOLA', (ano) => {
  cy.get('@concursoUuid').then((concursoUuid) => {
    consultarTotais({ ano, concursoUuid }).then(({ cargoDiretor }) => {
      expect(cargoDiretor, 'Cargo fora do concurso não deve aparecer na extração do concurso').to.be.undefined
    })
  })
})

Then('o total de autorizações do cargo DIRETOR DE ESCOLA no resumo por cargo deve ter aumentado {int}', (quantidade) => {
  cy.get('@resumoDiretor').then((antes) => {
    totalDoDiretorNoResumo().then((depois) => {
      expect(depois, 'Total do cargo DIRETOR DE ESCOLA no resumo por cargo').to.eq(antes + quantidade)
    })
  })
})

Then('a extração de dados CONCURSO deve trazer exatamente os anos {string}', (anos) => {
  cy.get('@response').then((res) => {
    expect(Object.keys(res.body), 'Anos da extração').to.have.members(anos.split(',').map((a) => a.trim()))
  })
})

Then('na extração de dados CONCURSO o ano {int} deve estar zerado', (ano) => {
  cy.get('@response').then((res) => {
    const dados = res.body[String(ano)]
    expect(dados, `Ano ${ano} na extração`).to.exist
    expect(dados['autorizacoes-publicadas'], `Total de ${ano}`).to.eq(0)
    expect(dados.cargos, `Cargos de ${ano}`).to.be.empty
  })
})

Then('em cada ano da extração de dados CONCURSO o total deve ser igual à soma dos cargos', () => {
  cy.get('@response').then((res) => {
    Object.entries(res.body).forEach(([ano, dados]) => {
      const soma = dados.cargos.reduce((acc, c) => acc + c.autorizacoes, 0)
      expect(dados['autorizacoes-publicadas'], `Total de ${ano} x soma dos cargos`).to.eq(soma)
    })
  })
})

Then('em cada ano da extração de dados CONCURSO os cargos devem estar em ordem alfabética', () => {
  cy.get('@response').then((res) => {
    Object.entries(res.body).forEach(([ano, dados]) => {
      const nomes = dados.cargos.map((c) => normalizarParaOrdenacao(c.nome))
      expect(nomes, `Ordem dos cargos em ${ano}`).to.deep.eq([...nomes].sort())
    })
  })
})

Then('cada cargo da extração de dados CONCURSO deve ter os campos:', (dataTable) => {
  const campos = dataTable.rawTable.slice(1).map(([campo]) => campo)
  cy.get('@response').then((res) => {
    Object.values(res.body).forEach((dados) => {
      dados.cargos.forEach((cargo) => {
        campos.forEach((campo) => expect(cargo, `Campo "${campo}" em ${cargo.nome}`).to.have.property(campo))
      })
    })
  })
})

Then('o erro CONCURSO do campo {string} deve mencionar {string}', (campo, mensagem) => {
  // Em filtros que são listas (como `anos`) o erro vem por posição:
  // {"anos": {"0": ["..."]}}; por isso compara o texto serializado.
  cy.get('@response').then((res) => {
    expect(res.body, `Erro do campo "${campo}"`).to.have.property(campo)
    expect(JSON.stringify(res.body[campo])).to.include(mensagem)
  })
})

// Assertivas de conteúdo

Then('a resposta CONCURSO deve ter o campo {string} igual a {string}', (campo, valor) => {
  cy.get('@response').then((res) => {
    expect(String(res.body[campo]), `Campo "${campo}"`).to.eq(valor)
  })
})

Then('a resposta CONCURSO deve ter os campos:', (dataTable) => {
  const campos = dataTable.rawTable.slice(1).map(([campo]) => campo)
  cy.get('@response').then((res) => {
    campos.forEach((campo) => expect(res.body, `Campo "${campo}"`).to.have.property(campo))
  })
})

Then('cada registro CONCURSO retornado deve ter os campos:', (dataTable) => {
  const campos = dataTable.rawTable.slice(1).map(([campo]) => campo)
  cy.get('@response').then((res) => {
    const registros = registrosDaResposta(res.body)
    expect(registros, 'Lista de registros').to.not.be.empty
    registros.forEach((registro) => {
      campos.forEach((campo) => expect(registro, `Campo "${campo}" em ${registro.uuid}`).to.have.property(campo))
    })
  })
})

Then('todos os registros CONCURSO retornados devem ter o campo {string} igual a {string}', (campo, valor) => {
  cy.get('@response').then((res) => {
    registrosDaResposta(res.body).forEach((registro) => {
      expect(String(registro[campo]), `Campo "${campo}" em ${registro.uuid}`).to.eq(valor)
    })
  })
})

Then('todos os registros CONCURSO retornados devem ter o campo {string} entre {string}', (campo, valores) => {
  const permitidos = valores.split(',').map((v) => v.trim())
  cy.get('@response').then((res) => {
    registrosDaResposta(res.body).forEach((registro) => {
      expect(permitidos, `Campo "${campo}" em ${registro.uuid}`).to.include(String(registro[campo]))
    })
  })
})

Then('a lista de resultados CONCURSO deve estar vazia', () => {
  cy.get('@response').then((res) => {
    expect(registrosDaResposta(res.body)).to.be.empty
    if (res.body.count !== undefined) {
      expect(res.body.count).to.eq(0)
    }
  })
})

Then('a mensagem de erro CONCURSO do campo {string} deve ser {string}', (campo, mensagem) => {
  cy.get('@response').then((res) => {
    expect(res.body, `Erro do campo "${campo}"`).to.have.property(campo)
    expect(res.body[campo]).to.include(mensagem)
  })
})

Then('a listagem CONCURSO deve seguir o contrato de paginação com {int} itens por página', (tamanho) => {
  cy.get('@response').then((res) => {
    expect(res.body).to.have.all.keys('links', 'count', 'page', 'page_size', 'results')
    expect(res.body.links).to.have.all.keys('next', 'previous')
    expect(res.body.page_size).to.eq(tamanho)
    expect(res.body.results.length).to.be.at.most(tamanho)
    if (res.body.count > tamanho * res.body.page) {
      expect(res.body.links.next, 'Deve haver link para a próxima página').to.be.a('string')
    }
  })
})

Then('os registros CONCURSO devem estar ordenados por {string} em ordem {string}', (campo, ordem) => {
  // Compara ignorando caixa, acentos e pontuação, como faz a collation do banco.
  cy.get('@response').then((res) => {
    const valores = registrosDaResposta(res.body).map((r) => normalizarParaOrdenacao(r[campo]))
    const esperado = [...valores].sort()
    if (ordem === 'decrescente') {
      esperado.reverse()
    }
    expect(valores, `Ordenação ${ordem} por ${campo}`).to.deep.eq(esperado)
  })
})
