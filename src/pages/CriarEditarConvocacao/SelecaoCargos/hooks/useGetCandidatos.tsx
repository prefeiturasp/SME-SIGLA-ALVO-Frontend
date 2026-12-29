// src/pages/CriarEditarConvocacao/SelecaoCargos/hooks/useGetCandidatos.tsx
import { useQuery } from "@tanstack/react-query";
import { API } from "../../../../services";

export const useGetCandidatos = (
  buscarCandidatos: boolean = false,
  parametros?: { geral: number; pcd: number; nna: number, concurso_uuid: string }
) => {
  const { data: candidatosData, isLoading: candidatosIsLoading } = useQuery({
    queryKey: parametros 
      ? ["getCandidatosHabilitados", parametros] 
      : ["getCandidatos"],
    queryFn: ({ signal }) =>
      API.Candidatos.getCandidatosHabilitados(parametros!, { signal }).response,
    staleTime: 0,
    retry: 0,
    enabled: buscarCandidatos && !!parametros,
  });

  return {
    candidatosData: candidatosData,
    candidatosIsLoading,
    fetchCandidatosNow: (params: { geral: number; pcd: number; nna: number, concurso_uuid: string }) =>
      API.Candidatos.getCandidatosHabilitados(params).response,
  };
};


