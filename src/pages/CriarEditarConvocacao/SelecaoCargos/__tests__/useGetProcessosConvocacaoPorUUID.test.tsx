import React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useGetProcessosConvocacaoPorUUID } from '../hooks/useGetProcessosConvocacaoPorUUID';
import { API } from '../../../../services';

jest.mock('../../../../services', () => ({
  API: {
    Convocacao: {
      getProcessoConvocacaoPorUUID: jest.fn(() => ({ response: Promise.resolve({ uuid: 'u1', descricao: 'processo' }) })),
    },
  },
}));

const criarWrapper = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
};

describe('useGetProcessosConvocacaoPorUUID', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('consulta o processo pelo uuid', async () => {
    const { wrapper } = criarWrapper();
    const { result } = renderHook(() => useGetProcessosConvocacaoPorUUID('u1'), { wrapper });

    await waitFor(() => expect(result.current.processoConvocacaoData?.descricao).toBe('processo'));
    expect(API.Convocacao.getProcessoConvocacaoPorUUID).toHaveBeenCalledWith('u1', expect.any(Object));
  });

  it('volta a consultar quando a chave do processo é invalidada', async () => {
    const { wrapper, queryClient } = criarWrapper();
    const { result } = renderHook(() => useGetProcessosConvocacaoPorUUID('u1'), { wrapper });
    await waitFor(() => expect(result.current.processoConvocacaoData).toBeDefined());

    await queryClient.invalidateQueries({ queryKey: ['getProcessoConvocacaoPorUUID', 'u1'] });

    expect(API.Convocacao.getProcessoConvocacaoPorUUID).toHaveBeenCalledTimes(2);
  });
});
