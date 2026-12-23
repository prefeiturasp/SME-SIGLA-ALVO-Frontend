import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import DadosDoProcesso from '../DadosDoProcesso';
import { API } from '../../../services';

jest.mock('../../../services', () => ({
  API: {
    Concursos: {
      getConcursos: jest.fn(),
      getConcursosBff: jest.fn(),
    },
    Convocacao: {
      getProcessoConvocacaoPorUUID: jest.fn(),
      getProcessoConvocacaoPorUUIDBff: jest.fn(),
      postProcessoConvocacao: jest.fn(),
      patchProcessoConvocacao: jest.fn(),
      patchProcessoConvocacaoBff: jest.fn(),
      patchAtualizarPassoProcesso: jest.fn(),
      patchAtualizarPassoProcessoBff: jest.fn(),
    },
  },
}));

jest.mock('../../../routes/PermissionContextGuard', () => ({
  useGetPermissions: () => ({ can: () => true }),
}));

jest.mock('../../Base/BaseTela', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('../../Processos/NovaConvocacaoCandidatos/components/FormPrincipal', () => {
  const { useController } = require('react-hook-form');
  const Campo = ({ control, name }: any) => {
    const { field } = useController({ control, name });
    return <input aria-label={name} {...field} value={field.value ?? ''} />;
  };
  return {
    __esModule: true,
    default: ({ control }: any) => (
      <>
        {['concurso', 'tipo_escolha', 'descricao', 'data_convocacao', 'data_corte_vagas'].map((name) => (
          <Campo key={name} control={control} name={name} />
        ))}
      </>
    ),
  };
});

const resposta = <T,>(valor: T) => ({ response: Promise.resolve(valor), abort: jest.fn() });

const processo = {
  uuid: 'u1',
  concurso_uuid: 'c1',
  concurso_nome: 'Concurso 1',
  tipo_escolha: 'NOVA_AUTORIZACAO',
  descricao: 'Convocação 1',
  data_convocacao: '2026-12-23T10:00:00-03:00',
  data_corte_vagas: '2026-12-20T10:00:00-03:00',
  passo: 1,
};

const formulario = {
  concurso: processo.concurso_uuid,
  tipo_escolha: processo.tipo_escolha,
  descricao: processo.descricao,
  data_convocacao: processo.data_convocacao,
  data_corte_vagas: processo.data_corte_vagas,
};

const payload = {
  concurso_uuid: 'c1',
  concurso_nome: 'Concurso 1',
  tipo_escolha: processo.tipo_escolha,
  data_convocacao: processo.data_convocacao,
  data_corte_vagas: processo.data_corte_vagas,
};

const renderizar = (caminho: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <App>
        <MemoryRouter initialEntries={[caminho]}>
          <Routes>
            <Route path="/processos/convocacao/dados-processo/criar" element={<DadosDoProcesso />} />
            <Route path="/processos/convocacao/editar/:uuid/dados-processo" element={<DadosDoProcesso />} />
            <Route path="/processos/convocacao/editar/:uuid/selecao-cargos" element={<p>passo 2</p>} />
          </Routes>
        </MemoryRouter>
      </App>
    </QueryClientProvider>,
  );

const campo = (nome: string) => screen.getByLabelText(nome) as HTMLInputElement;
const avancar = () => fireEvent.click(screen.getByRole('button', { name: /Salvar e avançar/ }));

const esperarSemChamadaDireta = () => {
  expect(API.Concursos.getConcursos).not.toHaveBeenCalled();
  expect(API.Convocacao.getProcessoConvocacaoPorUUID).not.toHaveBeenCalled();
  expect(API.Convocacao.patchProcessoConvocacao).not.toHaveBeenCalled();
  expect(API.Convocacao.patchAtualizarPassoProcesso).not.toHaveBeenCalled();
};

describe('DadosDoProcesso via BFF', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.sessionStorage.clear();
    (API.Concursos.getConcursosBff as jest.Mock).mockImplementation(() =>
      resposta([{ value: 'c1', label: 'Concurso 1' }]),
    );
    (API.Concursos.getConcursos as jest.Mock).mockImplementation(() => resposta([]));
    (API.Convocacao.getProcessoConvocacaoPorUUIDBff as jest.Mock).mockImplementation(() => resposta(processo));
    (API.Convocacao.getProcessoConvocacaoPorUUID as jest.Mock).mockImplementation(() => resposta(processo));
    (API.Convocacao.postProcessoConvocacao as jest.Mock).mockImplementation(() => resposta(processo));
    (API.Convocacao.patchProcessoConvocacaoBff as jest.Mock).mockImplementation(() => resposta(processo));
    (API.Convocacao.patchProcessoConvocacao as jest.Mock).mockImplementation(() => resposta(processo));
    (API.Convocacao.patchAtualizarPassoProcessoBff as jest.Mock).mockImplementation(() => resposta(processo));
    (API.Convocacao.patchAtualizarPassoProcesso as jest.Mock).mockImplementation(() => resposta(processo));
  });

  it('cria a convocação e registra o passo pelo BFF', async () => {
    renderizar('/processos/convocacao/dados-processo/criar');
    await waitFor(() => expect(API.Concursos.getConcursosBff).toHaveBeenCalled());

    Object.entries(formulario).forEach(([nome, valor]) =>
      fireEvent.change(campo(nome), { target: { value: valor } }),
    );
    avancar();

    expect(await screen.findByText('passo 2')).toBeInTheDocument();
    expect(API.Convocacao.postProcessoConvocacao).toHaveBeenCalledWith({
      ...payload,
      descricao: processo.descricao,
    });
    expect(API.Convocacao.patchAtualizarPassoProcessoBff).toHaveBeenCalledWith('u1', 1);
    esperarSemChamadaDireta();
  });

  it('edita a convocação e registra o passo pelo BFF', async () => {
    renderizar('/processos/convocacao/editar/u1/dados-processo');
    await waitFor(() => expect(campo('descricao').value).toBe(processo.descricao));
    await waitFor(() => expect(API.Concursos.getConcursosBff).toHaveBeenCalled());

    fireEvent.change(campo('descricao'), { target: { value: 'Nova descrição' } });
    avancar();

    expect(await screen.findByText('passo 2')).toBeInTheDocument();
    expect(API.Convocacao.getProcessoConvocacaoPorUUIDBff).toHaveBeenCalledWith('u1', expect.any(Object));
    expect(API.Convocacao.getProcessoConvocacaoPorUUIDBff).toHaveBeenCalledTimes(2);
    expect(API.Convocacao.patchProcessoConvocacaoBff).toHaveBeenCalledWith('u1', {
      ...payload,
      descricao: 'Nova descrição',
    });
    expect(API.Convocacao.patchAtualizarPassoProcessoBff).toHaveBeenCalledWith('u1', 1);
    esperarSemChamadaDireta();
  });
});
