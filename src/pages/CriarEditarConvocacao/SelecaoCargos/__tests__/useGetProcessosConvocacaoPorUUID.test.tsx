import React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useGetProcessosConvocacaoPorUUID } from '../hooks/useGetProcessosConvocacaoPorUUID';
import { API } from '../../../../services';

jest.mock('../../../../services', () => ({
  API: {
    Convocacao: {
      getProcessoConvocacaoPorUUID: jest.fn(() => ({ response: Promise.resolve({ uuid: 'u1', descricao: 'direto' }) })),
      getProcessoConvocacaoPorUUIDBff: jest.fn(() => ({ response: Promise.resolve({ uuid: 'u1', descricao: 'bff' }) })),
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

  it('consulta direto o microsserviço por padrão', async () => {
    const { wrapper } = criarWrapper();
    const { result } = renderHook(() => useGetProcessosConvocacaoPorUUID('u1'), { wrapper });

    await waitFor(() => expect(result.current.processoConvocacaoData?.descricao).toBe('direto'));
    expect(API.Convocacao.getProcessoConvocacaoPorUUIDBff).not.toHaveBeenCalled();
  });

  it('consulta pelo BFF quando viaBff está ligado', async () => {
    const { wrapper } = criarWrapper();
    const { result } = renderHook(
      () => useGetProcessosConvocacaoPorUUID('u1', undefined, { viaBff: true }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.processoConvocacaoData?.descricao).toBe('bff'));
    expect(API.Convocacao.getProcessoConvocacaoPorUUID).not.toHaveBeenCalled();
  });

  it('é invalidado pelo mesmo prefixo de chave nos dois modos', async () => {
    const { wrapper, queryClient } = criarWrapper();
    const { result } = renderHook(
      () => useGetProcessosConvocacaoPorUUID('u1', undefined, { viaBff: true }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.processoConvocacaoData).toBeDefined());

    await queryClient.invalidateQueries({ queryKey: ['getProcessoConvocacaoPorUUID', 'u1'] });

    expect(API.Convocacao.getProcessoConvocacaoPorUUIDBff).toHaveBeenCalledTimes(2);
  });
});
