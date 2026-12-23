import { useMutation, useQueryClient } from "@tanstack/react-query";
import { API } from "../../../services";

export const usePatchPassoProcessoConvocacao = ({ viaBff = false }: { viaBff?: boolean } = {}) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ processoUuid, passo }: { processoUuid: string; passo: 1 | 2 | 3 | 4 }) =>
      (viaBff
        ? API.Convocacao.patchAtualizarPassoProcessoBff
        : API.Convocacao.patchAtualizarPassoProcesso)(processoUuid, passo).response,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["getProcessosConvocacao"] });
      queryClient.invalidateQueries({ queryKey: ["getProcessosConvocacaoOptions"] });
    },
  });
};
