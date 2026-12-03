import { useLocation, useParams } from "react-router-dom";

const BASE = "/gerenciar/concursos";

export const ROTA_LISTAGEM_CONCURSOS = BASE;

export interface IEstadoNavegacaoConcurso {
  houveAlteracao?: boolean;
  tipoFeedback?: "criado" | "atualizado";
}

export const seHouveAlteracao = (state: unknown): boolean => {
  return Boolean((state as IEstadoNavegacaoConcurso | null)?.houveAlteracao);
};

export const obterTipoFeedback = (
  state: unknown
): "criado" | "atualizado" | undefined => {
  return (state as IEstadoNavegacaoConcurso | null)?.tipoFeedback;
};

export const opcoesNavegacaoConcurso = (
  houveAlteracao: boolean,
  extras?: Omit<IEstadoNavegacaoConcurso, "houveAlteracao">
): { state: IEstadoNavegacaoConcurso } => ({
  state: { houveAlteracao, ...extras },
});

export const useModoConcurso = () => {
  const { pathname } = useLocation();
  const { uuid: uuidRota } = useParams();

  const isEdicao = pathname.includes("/editar/");

  const getStepPath = (stepIndex: number, uuid?: string): string | null => {
    if (isEdicao) {
      if (!uuid) return null;
      return `${BASE}/editar/${uuid}/passo-${stepIndex + 1}`;
    }
    if (!uuid) {
      return stepIndex === 0 ? `${BASE}/adicionar/passo-1` : null;
    }
    return `${BASE}/adicionar/${uuid}/passo-${stepIndex + 1}`;
  };

  return {
    isEdicao,
    uuidRota,
    getStepPath,
    labelTela: isEdicao ? "Editar concurso" : "Adicionar concurso",
    labelBotaoFinal: isEdicao ? "Salvar" : "Adicionar concurso",
  };
};
