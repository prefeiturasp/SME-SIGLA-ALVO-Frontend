import { useMutation, useQueryClient } from "@tanstack/react-query";
import { App } from "antd";
import { API } from "../../../../services";
import type { IConcursoPayload } from "../../../../services/resources/concursos/IConcursos";
import { ehErroNumeroProcessoDuplicado } from "../utils/erroConcurso";

export const usePatchConcurso = (silencioso = false, criacao = false) => {
  const queryClient = useQueryClient();
  const { notification } = App.useApp();

  return useMutation({
    mutationFn: ({
      uuid,
      payload,
    }: {
      uuid: string;
      payload: Partial<IConcursoPayload>;
    }) => API.Concursos.patchConcurso(uuid, payload).response,
    onSuccess: (data, { uuid }) => {
      queryClient.invalidateQueries({ queryKey: ["listarConcursos"] });
      queryClient.setQueryData(["getConcursoByUuid", uuid], data);
      if (silencioso) return;
      notification.success({
        message: "Sucesso!",
        description: "As alterações foram salvas.",
        placement: "top",
        duration: 3.5,
      });
    },
    onError: (error) => {
      if (ehErroNumeroProcessoDuplicado(error)) return;
      notification.error({
        message: "Erro!",
        description: criacao
          ? "Não conseguimos criar o concurso. Por favor, tente novamente!"
          : "Não conseguimos salvar as alterações. Por favor, tente novamente!",
        placement: "top",
        duration: 3.5,
      });
    },
  });
};
