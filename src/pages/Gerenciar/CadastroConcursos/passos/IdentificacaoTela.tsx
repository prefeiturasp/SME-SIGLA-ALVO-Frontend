import React, { useEffect } from "react";
import { App, Typography } from "antd";
import { useLocation, useNavigate } from "react-router-dom";
import BaseTela, { type TitleItem } from "../../../Base/BaseTela";
import FormConcurso from "../components/FormConcurso";
import { useConcursoForm } from "../hooks/useConcursoForm";
import {
  seHouveAlteracao,
  opcoesNavegacaoConcurso,
  ROTA_LISTAGEM_CONCURSOS,
  useModoConcurso,
} from "../hooks/useModoConcurso";
import { usePostConcurso } from "../hooks/usePostConcurso";
import { usePatchConcurso } from "../hooks/usePatchConcurso";
import { useGetConcursoByUuid } from "../../../GerenciamentoVagas/hooks/useGetConcursoPorUuid";
import { StepActionsConcurso } from "../components/StepActionsConcurso";
import { steps } from "../components/stepsConcurso";
import { useConcursoSteps } from "../components/useConcursoSteps";
import { CabecalhoPassosConcurso } from "../components/CabecalhoPassosConcurso";
import {
  detalheParaPasso1,
  montarPayloadPasso1,
  montarPayloadStatus,
} from "../utils/montarPayloadConcurso";
import { obterMensagemNumeroProcessoDuplicado } from "../utils/erroConcurso";
import { CardTitle, StyledCardWithoutBorder } from "@/components/ui";

const { Text } = Typography;

const IdentificacaoTela: React.FC = () => {
  const navigate = useNavigate();
  const { state } = useLocation();
  const { notification } = App.useApp();
  const houveAlteracaoAnterior = seHouveAlteracao(state);
  const current = 0;

  const { isEdicao, uuidRota, getStepPath, labelTela } = useModoConcurso();

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isValid, isDirty },
  } = useConcursoForm();

  const { concursoData: concurso } = useGetConcursoByUuid(
    uuidRota ?? "",
    undefined,
    { staleTime: 30_000 }
  );

  useEffect(() => {
    if (concurso) {
      reset(detalheParaPasso1(concurso));
    }
  }, [concurso]);

  const postConcurso = usePostConcurso(true);
  const patchConcurso = usePatchConcurso(true);

  const irParaEtapa = (
    stepIndex: number,
    uuid: string,
    houveAlteracao: boolean
  ) => {
    navigate(
      getStepPath(stepIndex, uuid) ?? ROTA_LISTAGEM_CONCURSOS,
      opcoesNavegacaoConcurso(houveAlteracao)
    );
  };

  const tratarErroProcessoDuplicado = (error: unknown) => {
    const mensagem = obterMensagemNumeroProcessoDuplicado(error);
    if (mensagem) {
      setError("numero_processo", { type: "manual", message: mensagem });
    }
  };

  const bloqueado = concurso?.situacao === "EM_ANDAMENTO";

  const salvarEIrPara = (destino: number) =>
    handleSubmit((valores) => {
      const payload = bloqueado
        ? montarPayloadStatus(valores)
        : montarPayloadPasso1(valores);

      if (uuidRota) {
        if (!isDirty) {
          irParaEtapa(destino, uuidRota, houveAlteracaoAnterior);
          return;
        }

        const payloadAtualizacao =
          !bloqueado && temEtapasSeguintesConcluidas
            ? { ...payload, passo: 1 }
            : payload;

        patchConcurso.mutate(
          { uuid: uuidRota, payload: payloadAtualizacao },
          {
            onSuccess: () => {
              if (temEtapasSeguintesConcluidas) {
                notification.warning({
                  message: "Etapas seguintes precisam ser revisadas",
                  description:
                    "As alterações realizadas podem impactar as próximas etapas. Revise-as antes de concluir.",
                  placement: "top",
                  duration: 4,
                });
              }
              irParaEtapa(destino, uuidRota, true);
            },
            onError: tratarErroProcessoDuplicado,
          }
        );
        return;
      }

      postConcurso.mutate(
        { ...payload, situacao: "INCOMPLETO", passo: 1 },
        {
          onSuccess: (data) =>
            irParaEtapa(destino, data.uuid, houveAlteracaoAnterior),
          onError: tratarErroProcessoDuplicado,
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
    uuid: uuidRota,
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

  const next = () => salvarEIrPara(1);

  const prev = () => {
    if (uuidRota) {
      navigate(
        ROTA_LISTAGEM_CONCURSOS,
        opcoesNavegacaoConcurso(houveAlteracaoAnterior)
      );
      return;
    }
    navigate(ROTA_LISTAGEM_CONCURSOS);
  };

  const cancel = () => {
    navigate(ROTA_LISTAGEM_CONCURSOS);
  };

  const opcoesIniciais = (concurso?.cargos ?? []).map((c) => ({
    value: c.uuid,
    label: `${c.codigo} - ${c.nome}`,
  }));

  const salvando = postConcurso.isPending || patchConcurso.isPending;

  return (
    <BaseTela breadcrumbItems={breadcrumbItems} title={labelTela}>
      <CabecalhoPassosConcurso
        current={current}
        items={stepItems}
        onChange={handleStepChange}
        modalAlteracoesAberto={modalAlteracoesAberto}
        salvando={salvando}
        onSalvarAlteracoes={confirmarSalvamento}
        onDescartarAlteracoes={confirmarDescarte}
        onCancelarNavegacao={cancelarNavegacao}
      />

      <StyledCardWithoutBorder
        style={{ marginTop: "1.25rem" }}
        variant="borderless"
      >
        <CardTitle>Identificação do concurso</CardTitle>
        <Text
          type="secondary"
          style={{ display: "block", marginTop: 8, marginBottom: 24 }}
        >
          Informe os dados que identificam o concurso e o processo
          administrativo correspondente.
        </Text>

        <FormConcurso
          control={control}
          erros={errors}
          opcoesIniciais={opcoesIniciais}
          bloqueado={bloqueado}
        />

        <StepActionsConcurso
          current={current}
          steps={steps}
          next={next}
          prev={prev}
          onCancel={cancel}
          canAvancar={isValid}
          loading={salvando}
        />
      </StyledCardWithoutBorder>
    </BaseTela>
  );
};

export default IdentificacaoTela;
