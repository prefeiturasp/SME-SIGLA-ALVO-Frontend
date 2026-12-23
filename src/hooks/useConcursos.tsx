// src/pages/Processos/NovaConvocacaoCandidatos/hooks/useConcursos.tsx
import { useQuery } from "@tanstack/react-query";
import { API } from "../services";

export const useConcursos = ({ viaBff = false }: { viaBff?: boolean } = {}) => {
  const { data: concursosData, isLoading: concursosOptionsIsLoading } = useQuery({
    queryKey: viaBff ? ["getConcursos", "bff"] : ["getConcursos"],
    queryFn: ({ signal }) =>
      (viaBff ? API.Concursos.getConcursosBff : API.Concursos.getConcursos)({ signal }).response,
    staleTime: 0,
    retry: 0,
  });

  return {
    concursosData: concursosData || [],
    concursosOptionsIsLoading,
  };
};
