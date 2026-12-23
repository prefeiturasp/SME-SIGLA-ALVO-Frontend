/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BASE_PATH?: string;
  readonly VITE_BFF_API_URL?: string;
  readonly VITE_PROCESSOS_CONVOCACAO_API_URL?: string;
  readonly VITE_CONCURSOS_API_URL?: string;
  readonly VITE_CANDIDATOS_API_URL?: string;
  readonly VITE_IMPORTACAO_ARQUIVOS_API_URL?: string;
  readonly VITE_ADMIN_USUARIOS_API_URL?: string;
  readonly VITE_ESCOLHAS_API_URL?: string;
  readonly VITE_AGENDA_API_URL?: string;
  readonly VITE_RELATORIOS_API_URL?: string;
  /** Somente uso local: quando "local", aplica sessão via query string. */
  readonly ENVIRONMENT?: string;
  /** URL base do portal SIGLA em ambiente local (ex.: http://localhost:5173). */
  readonly SIGLA_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare global {
  interface Window {
    __ENV__?: ImportMetaEnv;
  }
}
