import { useQuery } from "@tanstack/react-query";
import { API } from "../../../../services";
import type { AxiosRequestConfig } from "axios";

const useGetProcessosConvocacaoPorUUID = (
  uuid: string,
  axiosRequestConfig?: AxiosRequestConfig,
  { viaBff = false }: { viaBff?: boolean } = {},
) => {
  const { data: processoConvocacaoData, isLoading: processoConvocacaoIsLoading } = useQuery({
    queryKey: viaBff
      ? ["getProcessoConvocacaoPorUUID", uuid, "bff"]
      : ["getProcessoConvocacaoPorUUID", uuid],
    queryFn: ({ signal }) =>
      (viaBff
        ? API.Convocacao.getProcessoConvocacaoPorUUIDBff
        : API.Convocacao.getProcessoConvocacaoPorUUID)(
         uuid,
         { signal, ...axiosRequestConfig }
      ).response,
    retry: 0,
    enabled: !!uuid, // Só executa se uuid não for vazio/undefined
  });

  return {
    processoConvocacaoData,
    processoConvocacaoIsLoading,
  };
};

export { useGetProcessosConvocacaoPorUUID };