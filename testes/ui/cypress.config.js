const { defineConfig } = require('cypress')
const createBundler = require('@bahmutov/cypress-esbuild-preprocessor')
const preprocessor = require('@badeball/cypress-cucumber-preprocessor')
const createEsbuildPlugin = require('@badeball/cypress-cucumber-preprocessor/esbuild')
const allureWriter = require('@shelex/cypress-allure-plugin/writer')
const { cloudPlugin } = require('cypress-cloud/plugin')
const dotenv = require('dotenv')
const path = require('path')

dotenv.config({ path: path.resolve(__dirname, '.env') })

// Cypress guarda UM único handler por evento de ciclo de vida: um segundo
// on('after:spec', ...) substitui o anterior em silêncio. Mochawesome,
// Cucumber e cypress-cloud registram os mesmos eventos, então todos recebem
// este "on" composto, que acumula os handlers e os executa em sequência
// (na ordem de registro) dentro de um único handler por evento.
const EVENTOS_COMPOSTOS = ['before:run', 'after:run', 'before:spec', 'after:spec', 'after:screenshot']

function criarOnComposto(on) {
  const handlers = {}
  return (evento, handler) => {
    if (!EVENTOS_COMPOSTOS.includes(evento)) return on(evento, handler)
    if (!handlers[evento]) {
      handlers[evento] = []
      on(evento, async (...args) => {
        let retorno
        for (const h of handlers[evento]) {
          const r = await h(...args)
          if (r === undefined) continue
          retorno = r
          // after:screenshot: o retorno pode alterar path/size/dimensions,
          // e o próximo handler deve receber os detalhes já atualizados.
          if (evento === 'after:screenshot') args[0] = { ...args[0], ...r }
        }
        return retorno
      })
    }
    handlers[evento].push(handler)
  }
}

module.exports = defineConfig({
  // cypress-mochawesome-reporter roda só localmente: no Jenkins (CI=true) o
  // pipeline usa mocha-allure-reporter (Jenkinsfile_qa); gerar mochawesome
  // também seria relatório duplicado.
  ...(process.env.CI
    ? {}
    : {
        reporter: 'cypress-mochawesome-reporter',
        reporterOptions: {
          reportDir: 'cypress/reports/mochawesome',
          reportFilename: '[status]_[datetime]-relatorio',
          reportPageTitle: 'Relatório de Testes — SME SIGLA ALVO',
          charts: true,
          embeddedScreenshots: true,
          inlineAssets: true,
          overwrite: false,
          // O reporter apaga .jsons/ ao final do merge (padrão true), antes do
          // hook after:run chamar scripts/gerar_dashboard.py, que lê justamente
          // esses JSONs brutos. Mantidos até o início da próxima execução.
          removeJsonsFolderAfterMerge: false,
        },
      }),

  e2e: {
    // Base URL configurável: usa API para testes de API, UI para testes de UI
    baseUrl: process.env.CYPRESS_BASE_URL || 'https://qa-sigla.sme.prefeitura.sp.gov.br',

    // No CI a seleção é feita pelas tags (env.tags) + filterSpecs.
    specPattern: 'cypress/e2e/**/*.feature',
    // Features incompletas ficam em em-andamento/ (fora do git) e não rodam.
    excludeSpecPattern: ['cypress/e2e/em-andamento/**'],

    supportFile: 'cypress/support/e2e.js',

    screenshotsFolder: 'cypress/screenshots',
    videosFolder: 'cypress/videos',

    // Evidências (vídeo/screenshot) só localmente; no Jenkins (CI) apenas executa.
    video: !process.env.CI,
    videoCompression: false,
    screenshotOnRunFailure: !process.env.CI,

    // Por padrão o Cypress apaga TODA a pasta de vídeos/screenshots no início
    // de cada "cypress run", mesmo quando a execução é filtrada por --spec.
    // Desativado para preservar evidências de execuções anteriores.
    trashAssetsBeforeRuns: false,

    chromeWebSecurity: false,
    defaultCommandTimeout: 20000,
    pageLoadTimeout: 90000,
    requestTimeout: 30000,
    responseTimeout: 60000,
    
    // Desabilita verificação de baseUrl no startup
    baseUrlMatchesPrimaryHostname: false,

    viewportWidth: 1920,
    viewportHeight: 1080,

    experimentalMemoryManagement: true,
    watchForFileChanges: false,

    retries: {
      runMode: 1,
      openMode: 0,
    },

    env: {
      // Detectar contexto de execução (CI=true na esteira Jenkins)
      CI: process.env.CI || false,

      // Jenkins (CI) roda só a suíte enxuta: smoke de API + cenários de UI
      // marcados com @esteira (somente leitura, sem gerar massa de dados —
      // a execução é diária em QA). Localmente roda tudo.
      // CYPRESS_TAGS sobrescreve nos dois casos.
      tags:
        process.env.CYPRESS_TAGS ||
        (process.env.CI
          ? '((@api and @smoke) or @esteira) and not @skip'
          : 'not @skip'),

      // cypress-plugin-api — mascara Authorization/credenciais no painel de requests
      hideCredentials: true,

      // Pausa (ms) após cada passo de API no modo interativo, para acompanhar
      // a execução no runner. Não se aplica ao cypress run nem ao Jenkins.
      API_STEP_DELAY_MS: process.env.API_STEP_DELAY_MS || 800,

      // API SIGLA — Processos Convocação (sem autenticação)
      SIGLA_BASE_URL: process.env.SIGLA_BASE_URL || 'https://qa-api-sigla.sme.prefeitura.sp.gov.br',
      SIGLA_BASE_PATH: '/ms-processos-convocacao/api/v1',

      // CONCURSO API — Processos Concursos
      CONCURSO_BASE_URL: process.env.CONCURSO_BASE_URL || 'https://qa-api-sigla.sme.prefeitura.sp.gov.br',
      CONCURSO_BASE_PATH: '/ms-processos-concursos/api/v1',

      // ESCOLHA API — Escolha de Vagas
      ESCOLHA_BASE_URL: process.env.ESCOLHA_BASE_URL || 'https://qa-api-sigla.sme.prefeitura.sp.gov.br',
      ESCOLHA_BASE_PATH: '/ms-escolha-vagas/api/v1',

      // IMPORTA API — Importação de Arquivos
      IMPORTA_BASE_URL: process.env.IMPORTA_BASE_URL || 'https://qa-api-sigla.sme.prefeitura.sp.gov.br',
      IMPORTA_BASE_PATH: '/ms-importa-arquivos/api/v1',

      // UI SIGLA — Frontend Base URL
      SIGLA_UI_BASE_URL: process.env.SIGLA_UI_BASE_URL || 'https://qa-sigla.sme.prefeitura.sp.gov.br/alvo',

      // CREDENCIAIS DE LOGIN — vêm só do .env (no Jenkins, da credencial
      // cypress_env_sigla). Sem valor padrão no código: o repositório é público.
      // Perfil Administrador
      SIGLA_LOGIN_RF: process.env.SIGLA_LOGIN_RF || '',
      SIGLA_LOGIN_SENHA: process.env.SIGLA_LOGIN_SENHA || '',

      // Perfil Visualização (Somente Leitura)
      SIGLA_LOGIN_RF_VISUALIZACAO: process.env.SIGLA_LOGIN_RF_VISUALIZACAO || '',
      SIGLA_LOGIN_SENHA_VISUALIZACAO: process.env.SIGLA_LOGIN_SENHA_VISUALIZACAO || '',

      // Nova senha digitada no modal de alterar senha (nunca submetida)
      SIGLA_NOVA_SENHA_TESTE: process.env.SIGLA_NOVA_SENHA_TESTE || '',
    },

    async setupNodeEvents(onOriginal, config) {
      const on = criarOnComposto(onOriginal)

      // =========================
      // ALLURE
      // =========================
      // Writer sempre registrado: no Jenkins o reporter é o mocha-allure-reporter
      // (Jenkinsfile_qa) e o writer anexa os dados do plugin. Usa só after:spec
      // e tasks, então não disputa o after:run do mochawesome abaixo.
      allureWriter(on, config)

      // =========================
      // MOCHAWESOME REPORTER + DASHBOARD LOCAL PÓS-EXECUÇÃO
      // =========================
      // Cypress só mantém UM handler por evento de ciclo de vida ('after:run'
      // incluso): registrar on('after:run', ...) mais de uma vez faz o último
      // registro substituir o anterior EM SILÊNCIO (sem erro/aviso). O antigo
      // require('cypress-mochawesome-reporter/plugin')(on) registra o próprio
      // 'after:run' dele — chamado depois do nosso, ele vencia e o dashboard
      // local nunca rodava (era esse o motivo do dashboard.html ficar
      // desatualizado). A solução é importar os hooks do reporter direto de
      // 'cypress-mochawesome-reporter/lib' e compor um único handler por
      // evento, chamando o hook do reporter e, na sequência, o dashboard. Ele
      // só roda localmente: nunca em CI (Jenkins seta CI=true), e uma falha
      // nele é só um aviso — nunca derruba a execução dos testes nem altera
      // o exit code.
      if (!process.env.CI) {
        const { beforeRunHook, afterRunHook } = require('cypress-mochawesome-reporter/lib')

        on('before:run', async (details) => {
          await beforeRunHook(details)
        })

        on('after:run', async (results) => {
          await afterRunHook(results)
          try {
            const { spawnSync } = require('child_process')
            const path = require('path')
            const script = path.join('scripts', 'gerar_dashboard.py')
            // Gerador é em Python (stdlib apenas) — tenta 'python3' e depois
            // 'python' (nome disponível no Windows); se nenhum interpretador
            // existir na máquina, apenas avisa e segue sem derrubar a suíte.
            let r = spawnSync('python3', [script], { stdio: 'inherit' })
            if (r.error) r = spawnSync('python', [script], { stdio: 'inherit' })
            if (r.error) {
              console.warn('Aviso: Python não encontrado (tentado python3 e python) — dashboard local não gerado.')
            } else if (r.status !== 0) {
              console.warn('Aviso: geração do dashboard local retornou código ' + r.status)
            }
          } catch (e) {
            console.warn('Aviso: falha ao gerar dashboard local (ignorado):', e.message)
          }
        })
      }

      // =========================
      // CUCUMBER
      // =========================
      await preprocessor.addCucumberPreprocessorPlugin(on, config)

      // No modo interativo (cypress open) mantém os snapshots de cada ação
      // para permitir navegar/"viajar no tempo" pelos passos após a execução.
      // No modo headless (cypress run / CI) mantém 0 para economizar memória.
      config.numTestsKeptInMemory = config.isInteractive ? 50 : 0

      on(
        'file:preprocessor',
        createBundler({
          plugins: [createEsbuildPlugin.default(config)],
        })
      )

      // =========================
      // TASKS
      // =========================
      on('task', {
        log(message) {
          console.log(message)
          return null
        },
        table(message) {
          console.table(message)
          return null
        },
        // Task para leitura segura de arquivos (não falha se não existir)
        lerArquivoSeguro(caminho) {
          try {
            const fs = require('fs')
            const path = require('path')
            const caminhoAbsoluto = path.isAbsolute(caminho)
              ? caminho
              : path.join(process.cwd(), caminho)
            if (fs.existsSync(caminhoAbsoluto)) {
              return fs.readFileSync(caminhoAbsoluto, 'utf8')
            }
            return null
          } catch (e) {
            console.error('Erro ao ler arquivo:', e.message)
            return null
          }
        }
      })

      // =====================
      // Cypress Cloud
      // =====================
      // Envia a execução ao Sorry-Cypress (cypress-dashboard.sme). Só é
      // ativado quando a suíte roda via "npx cypress-cloud run --record": o
      // CLI injeta currents_marker no env. Em "npx cypress run" (local e
      // esteira atual) o plugin não é carregado e nada muda. Deve ser o
      // ÚLTIMO passo: ele grava a config final para o CLI do cypress-cloud.
      const enhancedConfig = config.env.currents_marker
        ? await cloudPlugin(on, config)
        : config

      return enhancedConfig
    },
  },
})
