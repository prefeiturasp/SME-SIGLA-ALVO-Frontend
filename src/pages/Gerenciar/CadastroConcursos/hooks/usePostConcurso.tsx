import { useMutation, useQueryClient } from "@tanstack/react-query";
import { App } from "antd";
import { API } from "../../../../services";
import type { IConcursoPayload } from "../../../../services/resources/concursos/IConcursos";
import { ehErroNumeroProcessoDuplicado } from "../utils/erroConcurso";

export const usePostConcurso = (silencioso = false) => {
  const queryClient = useQueryClient();
  const { notification } = App.useApp();

  return useMutation({
    mutationFn: (payload: Partial<IConcursoPayload>) =>
      API.Concursos.postConcurso(payload).response,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["listarConcursos"] });
      if (data?.uuid) {
        queryClient.setQueryData(["getConcursoByUuid", data.uuid], data);
      }
      if (silencioso) return;
      notification.success({
        message: "Sucesso!",
        description: "O concurso foi criado.",
        placement: "top",
        duration: 3.5,
      });
    },
    onError: (error) => {
      if (ehErroNumeroProcessoDuplicado(error)) return;
      notification.error({
        message: "Erro!",
        description:
          "Não conseguimos criar o concurso. Por favor, tente novamente!",
        placement: "top",
        duration: 3.5,
      });
    },
  });
};
