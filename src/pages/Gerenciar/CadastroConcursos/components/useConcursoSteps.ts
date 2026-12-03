import { useMemo, useState } from "react";
import type { IConcursoDetalhe } from "../../../../services/resources/concursos/IConcursos";
import type { PassoRetangularItem } from "../../../CriarEditarConvocacao/components/StepsCards";
import { items } from "./stepsConcurso";

type UseConcursoStepsParams = {
  uuid?: string;
  concurso?: IConcursoDetalhe;
  currentStepIndex: number;
  onNavigate: (path: string) => void;
  getStepPath: (stepIndex: number, uuid?: string) => string | null;
  liberarTodos?: boolean;
  isDirty?: boolean;
  onSalvarAntesDeNavegar?: (destino: number) => void;
};

export function useConcursoSteps(params: UseConcursoStepsParams) {
  const {
    uuid,
    concurso,
    currentStepIndex,
    onNavigate,
    getStepPath,
    liberarTodos = false,
    isDirty = false,
    onSalvarAntesDeNavegar,
  } = params;

  const [etapaDestinoPendente, setEtapaDestinoPendente] = useState<
    number | null
  >(null);

  const passoSalvo = useMemo(() => {
    if (!uuid) return 0;
    if (concurso?.passo) return concurso.passo;
    if (concurso?.situacao === "COMPLETO") return 3;
    return Math.max(1, currentStepIndex);
  }, [uuid, concurso?.passo, concurso?.situacao, currentStepIndex]);

  const stepItems: PassoRetangularItem[] = useMemo(
    () =>
      items.map((item, index) => {
        const numeroPasso = index + 1;
        const concluida = numeroPasso <= passoSalvo;
        const anteriorConcluida = index === 0 || index <= passoSalvo;
        const isLocked =
          !liberarTodos &&
          index !== currentStepIndex &&
          !concluida &&
          !anteriorConcluida;

        const isFinished =
          index !== currentStepIndex &&
          (concluida || (liberarTodos && index < currentStepIndex));

        return {
          title: item.title,
          disabled: isLocked,
          status: isFinished ? ("finish" as const) : undefined,
        };
      }),
    [currentStepIndex, passoSalvo, liberarTodos]
  );

  const temEtapasSeguintesConcluidas = passoSalvo > currentStepIndex + 1;

  const navegarParaEtapa = (nextStep: number) => {
    const nextPath = getStepPath(nextStep, uuid);
    if (nextPath) onNavigate(nextPath);
  };

  const handleStepChange = (nextStep: number) => {
    if (nextStep === currentStepIndex) return;
    if (stepItems[nextStep]?.disabled) return;

    if (isDirty) {
      setEtapaDestinoPendente(nextStep);
      return;
    }

    navegarParaEtapa(nextStep);
  };

  const confirmarDescarte = () => {
    if (etapaDestinoPendente === null) return;
    const destino = etapaDestinoPendente;
    setEtapaDestinoPendente(null);
    navegarParaEtapa(destino);
  };

  const confirmarSalvamento = () => {
    if (etapaDestinoPendente === null) return;
    const destino = etapaDestinoPendente;
    setEtapaDestinoPendente(null);
    onSalvarAntesDeNavegar?.(destino);
  };

  const cancelarNavegacao = () => {
    setEtapaDestinoPendente(null);
  };

  return {
    stepItems,
    handleStepChange,
    temEtapasSeguintesConcluidas,
    modalAlteracoesAberto: etapaDestinoPendente !== null,
    confirmarDescarte,
    confirmarSalvamento,
    cancelarNavegacao,
  };
}
