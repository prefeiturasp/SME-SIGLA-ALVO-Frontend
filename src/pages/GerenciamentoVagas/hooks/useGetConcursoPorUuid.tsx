import { useQuery } from "@tanstack/react-query";
import { API } from "../../../services";
import type { AxiosRequestConfig } from "axios"; 

export const useGetConcursoByUuid = (
  uuid: string,
  axiosRequestConfig?: AxiosRequestConfig,
  options?: { staleTime?: number; refetchOnWindowFocus?: boolean }
) => {
  const { data: concursoData, isLoading: concursoIsLoading } = useQuery({
    queryKey: ["getConcursoByUuid", uuid],
    queryFn: ({ signal }) =>
      API.Concursos.getConcursoByUuid(uuid, { signal, ...axiosRequestConfig }).response,
    staleTime: options?.staleTime ?? 0,
    refetchOnWindowFocus: options?.refetchOnWindowFocus ?? false,
    retry: 0,
    enabled: !!uuid
  });
 
  return {
    concursoData,
    concursoIsLoading,
  };
};
 