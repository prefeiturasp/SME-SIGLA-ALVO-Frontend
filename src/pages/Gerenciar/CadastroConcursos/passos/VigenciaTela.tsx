import React, { useEffect } from "react";
import { Typography } from "antd";
import { useLocation, useNavigate } from "react-router-dom";
import BaseTela, { type TitleItem } from "../../../Base/BaseTela";
import FormVigencia from "../components/FormVigencia";
import { useVigenciaForm } from "../hooks/useVigenciaForm";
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
  detalheParaPasso3,
  montarPayloadPasso3,
  montarPayloadVigenciaLiberada,
} from "../utils/montarPayloadConcurso";
import { CardTitle, StyledCardWithoutBorder } from "@/components/ui";

const { Text } = Typography;

const VigenciaTela: React.FC = () => {
  const navigate = useNavigate();
  const { state } = useLocation();
  const houveAlteracaoAnterior = seHouveAlteracao(state);
  const current = 2;

  const { isEdicao, uuidRota, getStepPath, labelTela, labelBotaoFinal } =
    useModoConcurso();
  const uuid = uuidRota;

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isValid, isDirty },
  } = useVigenciaForm();

  const { concursoData: concurso } = useGetConcursoByUuid(
    uuidRota ?? "",
    undefined,
    { staleTime: 30_000 }
  );

  useEffect(() => {
    if (concurso) {
      reset(detalheParaPasso3(concurso));
    }
  }, [concurso]);

  const patchConcurso = usePatchConcurso(true, !isEdicao);
  const bloqueado = concurso?.situacao === "EM_ANDAMENTO";

  const irParaListagem = (houveAlteracao: boolean) => {
    navigate(
      ROTA_LISTAGEM_CONCURSOS,
      opcoesNavegacaoConcurso(houveAlteracao, {
        tipoFeedback: isEdicao ? "atualizado" : "criado",
      })
    );
  };

  const salvarEIrPara = (destino: number) =>
    handleSubmit((valores) => {
      if (!uuidRota) return;

      const payload = bloqueado
        ? montarPayloadVigenciaLiberada(valores)
        : montarPayloadPasso3(valores);

      patchConcurso.mutate(
        { uuid: uuidRota, payload },
        {
          onSuccess: () => {
            navigate(
              getStepPath(destino, uuid) ?? ROTA_LISTAGEM_CONCURSOS,
              opcoesNavegacaoConcurso(true)
            );
          },
        }
      );
    })();

  const {
    stepItems,
    handleStepChange,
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

  const next = handleSubmit((valores) => {
    if (!uuidRota) return;

    if (!isDirty && isEdicao) {
      irParaListagem(houveAlteracaoAnterior);
      return;
    }

    const payload = bloqueado
      ? montarPayloadVigenciaLiberada(valores)
      : {
          ...montarPayloadPasso3(valores),
          situacao: "COMPLETO" as const,
          passo: 3,
        };
    patchConcurso.mutate(
      { uuid: uuidRota, payload },
      { onSuccess: () => irParaListagem(true) }
    );
  });

  const prev = () => {
    navigate(
      getStepPath(1, uuid) ?? ROTA_LISTAGEM_CONCURSOS,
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
        <CardTitle>Vigência</CardTitle>
        <Text
          type="secondary"
          style={{ display: "block", marginTop: 8, marginBottom: 24 }}
        >
          Informe as datas que definem a validade e a vigência do concurso.
        </Text>

        <FormVigencia control={control} erros={errors} bloqueado={bloqueado} />

        <StepActionsConcurso
          current={current}
          steps={steps}
          next={next}
          prev={prev}
          onCancel={cancel}
          canAvancar={isValid}
          loading={patchConcurso.isPending}
          labelFinal={labelBotaoFinal}
        />
      </StyledCardWithoutBorder>
    </BaseTela>
  );
};

export default VigenciaTela;
