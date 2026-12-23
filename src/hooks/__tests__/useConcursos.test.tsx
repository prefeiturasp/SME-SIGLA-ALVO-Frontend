import React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useConcursos } from '../useConcursos';
import { API } from '../../services';

jest.mock('../../services', () => ({
  API: {
    Concursos: {
      getConcursos: jest.fn(() => ({ response: Promise.resolve({ results: [{ value: 'c1', label: 'Concurso 1' }] }) })),
      getConcursosBff: jest.fn(() => ({ response: Promise.resolve([{ value: 'c2', label: 'Concurso 2' }]) })),
    },
  },
}));

const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
};

describe('useConcursos', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('retorna concursosData e concursosOptionsIsLoading', async () => {
    const { result } = renderHook(() => useConcursos(), { wrapper });

    expect(result.current.concursosOptionsIsLoading).toBe(true);

    await waitFor(() => {
      expect(result.current.concursosOptionsIsLoading).toBe(false);
    });

    expect(Array.isArray(result.current.concursosData)).toBe(false);
    expect(API.Concursos.getConcursos).toHaveBeenCalled();
    expect(API.Concursos.getConcursosBff).not.toHaveBeenCalled();
  });

  it('busca pelo BFF quando viaBff está ligado', async () => {
    const { result } = renderHook(() => useConcursos({ viaBff: true }), { wrapper });

    await waitFor(() => {
      expect(result.current.concursosData).toEqual([{ value: 'c2', label: 'Concurso 2' }]);
    });

    expect(API.Concursos.getConcursos).not.toHaveBeenCalled();
  });
});
