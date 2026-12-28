import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { usePatchPassoProcessoConvocacao } from '../usePatchPassoProcessoConvocacao';
import { API } from '../../../../services';

jest.mock('../../../../services', () => ({
  API: {
    Convocacao: {
      patchAtualizarPassoProcesso: jest.fn(() => ({ response: Promise.resolve({ uuid: 'u1' }) })),
    },
  },
}));

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe('usePatchPassoProcessoConvocacao', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('atualiza o passo do processo', async () => {
    const { result } = renderHook(() => usePatchPassoProcessoConvocacao(), { wrapper });

    await act(() => result.current.mutateAsync({ processoUuid: 'u1', passo: 2 }));

    expect(API.Convocacao.patchAtualizarPassoProcesso).toHaveBeenCalledWith('u1', 2);
  });
});
