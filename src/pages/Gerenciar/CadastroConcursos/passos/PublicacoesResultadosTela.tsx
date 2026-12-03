import React, { useEffect } from "react";
import { App, Typography } from "antd";
import { useLocation, useNavigate } from "react-router-dom";
import BaseTela, { type TitleItem } from "../../../Base/BaseTela";
import FormPublicacoesResultados from "../components/FormPublicacoesResultados";
import { usePublicacoesResultadosForm } from "../hooks/usePublicacoesResultadosForm";
import {
  seHouveAlteracao,
  opcoesNavegacaoConcurso,
  ROTA_LISTAGEM_CONCURSOS,
  useModoConcurso,
} from "../hooks/useModoConcurso";
import { usePatchConcurso } from "../hooks/usePatchConcurso";
import { useGetConcursoByUuid } from "../../../GerenciamentoVagas/hooks/useGetConcursoPorUuid";
import { StepActionsConcurso } from "../components/StepActionsConcurso";
import { steps } from "../components/stepsConcurso";
import { useConcursoSteps } from "../components/useConcursoSteps";
import { CabecalhoPassosConcurso } from "../components/CabecalhoPassosConcurso";
import {
  detalheParaPasso2,
  montarPayloadPasso2,
  montarPayloadRetificacoesLiberada,
} from "../utils/montarPayloadConcurso";
import { CardTitle, StyledCardWithoutBorder } from "@/components/ui";

const { Text } = Typography;

const PublicacoesResultadosTela: React.FC = () => {
  const navigate = useNavigate();
  const { state } = useLocation();
  const { notification } = App.useApp();
  const houveAlteracaoAnterior = seHouveAlteracao(state);
  const current = 1;

  const { isEdicao, uuidRota, getStepPath, labelTela } = useModoConcurso();
  const uuid = uuidRota;

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isValid, isDirty },
  } = usePublicacoesResultadosForm();

  const { concursoData: concurso } = useGetConcursoByUuid(
    uuidRota ?? "",
    undefined,
    { staleTime: 30_000 }
  );

  useEffect(() => {
    if (concurso) {
      reset(detalheParaPasso2(concurso));
    }
  }, [concurso]);

  const patchConcurso = usePatchConcurso(true);
  const bloqueado = concurso?.situacao === "EM_ANDAMENTO";

  const irParaEtapa = (stepIndex: number, houveAlteracao: boolean) => {
    navigate(
      getStepPath(stepIndex, uuid) ?? ROTA_LISTAGEM_CONCURSOS,
      opcoesNavegacaoConcurso(houveAlteracao)
    );
  };

  const salvarEIrPara = (destino: number) =>
    handleSubmit((valores) => {
      if (!uuidRota) return;

      const precisaAvancarPasso = !bloqueado && (concurso?.passo ?? 1) < 2;

      if (!isDirty && !precisaAvancarPasso) {
        irParaEtapa(destino, houveAlteracaoAnterior);
        return;
      }

      const payload = bloqueado
        ? montarPayloadRetificacoesLiberada(valores)
        : { ...montarPayloadPasso2(valores), passo: 2 };

      patchConcurso.mutate(
        { uuid: uuidRota, payload },
        {
          onSuccess: () => {
            if (isDirty && temEtapasSeguintesConcluidas) {
              notification.warning({
                message: "Etapas seguintes precisam ser revisadas",
                description:
                  "As alterações realizadas podem impactar as próximas etapas. Revise-as antes de concluir.",
                placement: "top",
                duration: 4,
              });
            }
            irParaEtapa(destino, isDirty || houveAlteracaoAnterior);
          },
        }
      );
    })();

  const {
    stepItems,
    handleStepChange,
    temEtapasSeguintesConcluidas,
    modalAlteracoesAberto,
    confirmarDescarte,
    confirmarSalvamento,
    cancelarNavegacao,
  } = useConcursoSteps({
    uuid,
    concurso,
    currentStepIndex: current,
    onNavigate: (path) =>
      navigate(path, opcoesNavegacaoConcurso(houveAlteracaoAnterior)),
    getStepPath,
    liberarTodos: isEdicao,
    isDirty,
    onSalvarAntesDeNavegar: salvarEIrPara,
  });

  const breadcrumbItems = [
    { title: <Text strong>Gerenciar</Text> },
    {
      title: (
        <Text
          style={{ cursor: "pointer" }}
          onClick={() => navigate(ROTA_LISTAGEM_CONCURSOS)}
        >
          Cadastro de concursos
        </Text>
      ),
    },
    { title: labelTela },
  ] as TitleItem[];

  const next = () => salvarEIrPara(2);

  const prev = () => {
    navigate(
      getStepPath(0, uuid) ?? ROTA_LISTAGEM_CONCURSOS,
      opcoesNavegacaoConcurso(houveAlteracaoAnterior)
    );
  };

  const cancel = () => {
    navigate(ROTA_LISTAGEM_CONCURSOS);
  };

  return (
    <BaseTela breadcrumbItems={breadcrumbItems} title={labelTela}>
      <CabecalhoPassosConcurso
        current={current}
        items={stepItems}
        onChange={handleStepChange}
        modalAlteracoesAberto={modalAlteracoesAberto}
        salvando={patchConcurso.isPending}
        onSalvarAlteracoes={confirmarSalvamento}
        onDescartarAlteracoes={confirmarDescarte}
        onCancelarNavegacao={cancelarNavegacao}
      />

      <StyledCardWithoutBorder
        style={{ marginTop: "1.25rem" }}
        variant="borderless"
      >
        <CardTitle>Publicações e resultados</CardTitle>
        <Text
          type="secondary"
          style={{ display: "block", marginTop: 8, marginBottom: 24 }}
        >
          Registre as principais publicações e os resultados divulgados ao longo
          do concurso.
        </Text>

        <FormPublicacoesResultados
          control={control}
          erros={errors}
          bloqueado={bloqueado}
        />

        <StepActionsConcurso
          current={current}
          steps={steps}
          next={next}
          prev={prev}
          onCancel={cancel}
          canAvancar={isValid}
          loading={patchConcurso.isPending}
        />
      </StyledCardWithoutBorder>
    </BaseTela>
  );
};

export default PublicacoesResultadosTela;
