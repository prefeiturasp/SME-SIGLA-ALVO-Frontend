import { useState, useCallback, useRef, useMemo } from "react";
import { useParams } from "react-router-dom";
import { useForm, type Resolver } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import dayjs from "dayjs";
import { useGetProcessosConvocacaoPorUUID } from "../../SelecaoCargos/hooks/useGetProcessosConvocacaoPorUUID";
import { useGetConcursoByUuid } from "../../SelecaoCargos/hooks/useGetConcursosPorUuid";
import useAgendaSchema, { type IAgendaFields } from "./useAgendaSchema";
import type { IAgenda, IAgendaCreate } from "../../../../services/resources/agenda/IAgenda";
import { usePostAgenda } from "./usePostAgenda";
import { useDeleteAgenda } from "./useDeleteAgenda";
import { usePatchAgenda } from "./usePatchAgenda";
import { useGetAgendas } from "./useGetAgendas";
import { getCargosProcesso } from "../../../../services/resources/convocacao";
import { App } from "antd";

export type CargoAdicionado = {
  uuid: string;
  nome: string;
  cargo_codigo?: string;
  vagas: number;
  geral: number;
  pcd: number;
  nna: number;
  totalCandidatos: number;
  candidatos_uuids?: string[];
};

export type VagasInfo = {
  totalGeral: number;
  totalPcd: number;
  totalNna: number;
};

export type Option = { value: string; label: string };

export type PeriodoItem = {
  id: number;
  uuid?: string;
  cargo: string;
  cargoUuid?: string;
  classificacao: number;
  dataEscolha: string;
  sessao: string;
  horario: string;
  horaInicio?: string;
  horaFim?: string;
  isRetardatario?: boolean;
  tipoEscolha?: string;
  modalidade?: 'PRESENCIAL' | 'ONLINE' | null;
  numeroSessao?: number;
  dataEscolhaOriginal?: any;
  horaInicioOriginal?: any;
  horaFimOriginal?: any;
  processoConvocacaoUuid?: string;
  escolhaEm?: string;
  nomeacaoEm?: string;
};

const toComparablePeriodo = (periodo: PeriodoItem) => ({
  uuid: periodo.uuid ?? null,
  id: periodo.id,
  cargoUuid: periodo.cargoUuid ?? null,
  cargo: periodo.cargo,
  classificacao: periodo.classificacao,
  dataEscolha: periodo.dataEscolha,
  sessao: periodo.sessao,
  horario: periodo.horario,
  horaInicio: periodo.horaInicio ?? null,
  horaFim: periodo.horaFim ?? null,
  tipoEscolha: periodo.tipoEscolha ?? null,
  isRetardatario: !!periodo.isRetardatario,
  escolhaEm: periodo.escolhaEm ?? null,
  nomeacaoEm: periodo.nomeacaoEm ?? null,
});

export const MAX_CANDIDATOS_POR_AGENDA = 30;

export const MENSAGEM_LIMITE_REDISTRIBUICAO =
  "O valor não pode ser alterado pois ultrapassaria o limite de 30 candidatos nas outras agendas.";

export const HORA_INICIO_MAX_AGENDA = 16;
export const MENSAGEM_LIMITE_HORA_INICIO = "Hora de início de uma das sessões chegou no limite de 16h";

export const ordenarSessoesPresenciais = (periodos: PeriodoItem[], cargo: string) =>
  periodos
    .filter((periodo) => periodo.cargo === cargo && !periodo.isRetardatario && periodo.tipoEscolha === "PRESENCIAL")
    .sort((a, b) => {
      if (a.dataEscolha !== b.dataEscolha) {
        return a.dataEscolha.localeCompare(b.dataEscolha);
      }
      return a.horario.localeCompare(b.horario);
    });

const toMinutesHorario = (time: string | number | undefined): number => {
  if (!time || typeof time !== "string") return 0;
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + (minutes || 0);
};

const fromMinutesHorario = (totalMinutes: number): string => {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
};

const horariosSobrepostos = (
  inicio1: string,
  fim1: string,
  inicio2: string,
  fim2: string
): boolean =>
  toMinutesHorario(inicio1) < toMinutesHorario(fim2) &&
  toMinutesHorario(fim1) > toMinutesHorario(inicio2);

export const buildHorarioFields = (horaInicio: string, horaFim: string) => ({
  horaInicio,
  horaFim,
  horario: `${horaInicio} às ${horaFim}`,
  horaInicioOriginal: dayjs(`2000-01-01 ${horaInicio}`),
  horaFimOriginal: dayjs(`2000-01-01 ${horaFim}`),
});

/** Empurra agendas seguintes (+1h em cadeia) quando o novo horário conflita com elas. */
export const calcularCascataHorarios = (
  periodos: PeriodoItem[],
  key: number,
  novaHoraInicio: string,
  novaHoraFim: string
):
  | { ok: true; updates: Map<number, ReturnType<typeof buildHorarioFields>> }
  | { ok: false; message: string } => {
  const periodoAtual = periodos.find((p) => p.id === key);
  const updates = new Map<number, ReturnType<typeof buildHorarioFields>>();
  updates.set(key, buildHorarioFields(novaHoraInicio, novaHoraFim));

  if (!periodoAtual || periodoAtual.isRetardatario || periodoAtual.tipoEscolha !== "PRESENCIAL") {
    return { ok: true, updates };
  }

  const sessoesMesmaData = ordenarSessoesPresenciais(periodos, periodoAtual.cargo).filter(
    (p) => p.dataEscolha === periodoAtual.dataEscolha
  );
  const idx = sessoesMesmaData.findIndex((p) => p.id === key);
  if (idx === -1) {
    return { ok: true, updates };
  }

  for (let i = 0; i < idx; i++) {
    const anterior = sessoesMesmaData[i];
    if (
      anterior.horaInicio &&
      anterior.horaFim &&
      horariosSobrepostos(novaHoraInicio, novaHoraFim, anterior.horaInicio, anterior.horaFim)
    ) {
      return {
        ok: false,
        message: "Horário conflita com uma agenda anterior. Escolha um horário posterior.",
      };
    }
  }

  let prevFimMin = toMinutesHorario(novaHoraFim);

  for (let i = idx + 1; i < sessoesMesmaData.length; i++) {
    const sessao = sessoesMesmaData[i];
    const inicioMin = toMinutesHorario(sessao.horaInicio);

    if (inicioMin < prevFimMin) {
      const novoInicioMin = prevFimMin;
      const novoFimMin = novoInicioMin + 60;

      if (novoInicioMin > HORA_INICIO_MAX_AGENDA * 60) {
        return {
          ok: false,
          message: MENSAGEM_LIMITE_HORA_INICIO,
        };
      }

      updates.set(
        sessao.id,
        buildHorarioFields(fromMinutesHorario(novoInicioMin), fromMinutesHorario(novoFimMin))
      );
      prevFimMin = novoFimMin;
    } else {
      prevFimMin = toMinutesHorario(sessao.horaFim) || prevFimMin;
    }
  }

  return { ok: true, updates };
};

export const simularRedistribuicaoClassificacao = (
  sessoesOrdenadas: PeriodoItem[],
  idxEdicao: number,
  novaClassificacao: number,
  maxPorSessao = MAX_CANDIDATOS_POR_AGENDA
): { valid: boolean; carryRestante: number } => {
  const sessaoEditada = sessoesOrdenadas[idxEdicao];
  const novaClassificacaoLimitada = Math.min(novaClassificacao, maxPorSessao);

  if (!sessaoEditada || novaClassificacaoLimitada < 1) {
    return { valid: false, carryRestante: 0 };
  }

  let carry = (sessaoEditada.classificacao ?? 0) - novaClassificacaoLimitada;

  for (let i = idxEdicao + 1; i < sessoesOrdenadas.length; i++) {
    if (carry === 0) break;

    const sessao = sessoesOrdenadas[i];
    const atual = sessao.classificacao ?? 1;

    if (carry > 0) {
      const espaco = Math.max(0, maxPorSessao - atual);
      carry -= Math.min(carry, espaco);
    } else {
      const removivel = Math.max(0, atual - 1);
      carry += Math.min(-carry, removivel);
    }
  }

  return { valid: carry === 0, carryRestante: carry };
};

export const useAgenda = () => {
  const { uuid } = useParams<{ uuid: string }>();
  
  // Estado para armazenar os cargos selecionados do step anterior
  const [cargosAdicionados, setCargosAdicionados] = useState<CargoAdicionado[]>([]);
  const [vagasInfo, setVagasInfo] = useState<VagasInfo>({
    totalGeral: 0,
    totalPcd: 0,
    totalNna: 0,
  });

  // Estado para controlar um único card de agenda aberto
  const [agendaAberto, setAgendaAberto] = useState<{
    cargoUuid: string;
    cargo: CargoAdicionado;
    cargo_codigo: string;
  } | null>(null);

  // Estados para controlar os períodos e sessões da agenda
  const [isRetardatario, setIsRetardatario] = useState(false);
  const [periodosList, setPeriodosList] = useState<PeriodoItem[]>([]);
  const periodosIniciaisRef = useRef<PeriodoItem[]>([]);
  const [periodosBaselineVersion, setPeriodosBaselineVersion] = useState(0);
  const [contadorSessao, setContadorSessao] = useState(1);
  const [editingKey, setEditingKey] = useState<number | null>(null);
  
  // Estado para controlar expansão automática da tabela
  const [cargoParaExpandir, setCargoParaExpandir] = useState<string | null>(null);

  // Estados para controle de API
  const [agendasLoading, setAgendasLoading] = useState(false);
  const { notification } = App.useApp();
  const postAgendaMutation = usePostAgenda();
  const patchAgendaMutation = usePatchAgenda();
  const deleteAgendaMutation = useDeleteAgenda();

  const { processoConvocacaoData, processoConvocacaoIsLoading } = useGetProcessosConvocacaoPorUUID(uuid!);
  const { concursoData, concursoIsLoading } = useGetConcursoByUuid(processoConvocacaoData?.concurso_uuid || '');
  // Memorizar o request para estabilizar o objeto e não recriar a cada render
  const agendasListRequest = useMemo(
    () =>
      uuid && processoConvocacaoData
        ? {
            pagination: { page: 1, page_size: 100 },
            filters: { processo_convocacao_uuid: uuid },
          }
        : undefined,
    [uuid, processoConvocacaoData]
  );
  const { agendasData, agendasIsLoading } = useGetAgendas(agendasListRequest);

  // Quando a primeira agenda for ONLINE, a API pode retornar a lista de candidatos faltantes
  // Preferir a nova chave candidatos_faltantes_uuids; manter compatibilidade com candidatos_uuids_restantes
  const candidatosFaltantesUuidsList = useMemo(() => {
    const root: any = agendasData as any;
    const arr = root?.candidatos_faltantes_uuids ?? root?.candidatos_uuids_restantes;
    return Array.isArray(arr) ? (arr as string[]) : undefined;
  }, [agendasData]);
  const candidatosFaltantesCount = useMemo(
    () => (Array.isArray(candidatosFaltantesUuidsList) ? candidatosFaltantesUuidsList.length : undefined),
    [candidatosFaltantesUuidsList]
  );
  // logs removidos para evitar repetições em renderizações
  const mapAgendaToPeriodoItem = useCallback((agenda: IAgenda): PeriodoItem => {
    const dataEscolhaOriginal = agenda.escolha_em ? dayjs(agenda.escolha_em) : null;
    const horaInicioOriginal = agenda.hora_convocacao_inicio 
      ? dayjs(`2000-01-01 ${agenda.hora_convocacao_inicio}`) 
      : null;
    const horaFimOriginal = agenda.hora_convocacao_fim 
      ? dayjs(`2000-01-01 ${agenda.hora_convocacao_fim}`) 
      : null;

    // Formatar data de escolha
    let dataEscolhaFormatada: string;
    if (agenda.escolha_em) {
      dataEscolhaFormatada = dayjs(agenda.escolha_em).format('DD/MM/YYYY');
    } else {
      dataEscolhaFormatada = dayjs(agenda.data_escolha).format('DD/MM/YYYY');
    }

    // Formatar horário
    let horario: string;
    if (agenda.modalidade === 'Presencial' && horaInicioOriginal && horaFimOriginal) {
      horario = `${horaInicioOriginal.format('HH:mm')} às ${horaFimOriginal.format('HH:mm')}`;
    } else {
      horario = agenda.modalidade === 'Online' ? 'Online' : '—';
    }

    const stableId = agenda.uuid 
      ? parseInt(agenda.uuid.replace(/-/g, '').substring(0, 15), 16) 
      : Date.now() + Math.random();

    return {
      id: stableId,
      uuid: agenda.uuid,
      cargo: agenda.cargo_nome,
      cargoUuid: agenda.cargo_uuid,
      classificacao: agenda.classificacao || 0,
      dataEscolha: dataEscolhaFormatada,
      sessao: agenda.sessao || '—',
      horario: horario,
      horaInicio: horaInicioOriginal?.format('HH:mm'),
      horaFim: horaFimOriginal?.format('HH:mm'),
      isRetardatario: agenda.retardatario || false,
      tipoEscolha: agenda.modalidade || undefined,
      modalidade: agenda.modalidade || null,
      dataEscolhaOriginal: dataEscolhaOriginal,
      horaInicioOriginal: horaInicioOriginal,
      horaFimOriginal: horaFimOriginal,
      processoConvocacaoUuid: agenda.processo_convocacao_uuid,
      escolhaEm: agenda.escolha_em || undefined,
      nomeacaoEm: agenda.nomeacao_em || undefined,
    };
  }, []);

  const mapPeriodoItemToAgendaCreate = (
    periodo: PeriodoItem,
    _index?: number,
    candidatosSlice?: string[],
    cargoCodigo?: string
  ): IAgendaCreate => {
    let escolhaEm: string | null = null;
    if (periodo.dataEscolhaOriginal) {
      escolhaEm = dayjs(periodo.dataEscolhaOriginal).format('YYYY-MM-DD');
    } else if (periodo.escolhaEm) {
      escolhaEm = periodo.escolhaEm;
    }

    let nomeacaoEm: string | null = null;
    if (periodo.nomeacaoEm) {
      nomeacaoEm = periodo.nomeacaoEm;
    }

    let horaConvocacaoInicio: string | null = null;
    let horaConvocacaoFim: string | null = null;
    
    // Priorizar horaInicio/horaFim (strings) quando existirem, pois são os valores calculados corretos
    // Se não existirem, usar horaInicioOriginal/horaFimOriginal (dayjs objects)
    if (periodo.horaInicio && periodo.horaFim) {
      // horaInicio e horaFim são strings no formato "HH:mm"
      horaConvocacaoInicio = `${periodo.horaInicio}:00`;
      horaConvocacaoFim = `${periodo.horaFim}:00`;
    } else if (periodo.horaInicioOriginal && periodo.horaFimOriginal) {
      // horaInicioOriginal e horaFimOriginal são objetos dayjs
      horaConvocacaoInicio = dayjs(periodo.horaInicioOriginal).format('HH:mm:ss');
      horaConvocacaoFim = dayjs(periodo.horaFimOriginal).format('HH:mm:ss');
    }
    // Mapear tipoEscolha (interno MAIÚSCULO) para modalidade MAIÚSCULA no payload
    let modalidadeValue: 'PRESENCIAL' | 'ONLINE' | null = null;
    if (periodo.tipoEscolha === 'PRESENCIAL') modalidadeValue = 'PRESENCIAL';
    if (periodo.tipoEscolha === 'ONLINE') modalidadeValue = 'ONLINE';
    if (!modalidadeValue && periodo.modalidade) modalidadeValue = periodo.modalidade;

    return {
      ...(periodo.uuid && { uuid: periodo.uuid }),
      cargo_uuid: periodo.cargoUuid || '',
      cargo_nome: periodo.cargo,
      cargo_codigo: cargoCodigo,
      data_escolha: dayjs().toISOString(),
      modalidade: modalidadeValue,
      escolha_em: escolhaEm,
      nomeacao_em: nomeacaoEm,
      classificacao: periodo.classificacao || null,
      sessao: periodo.sessao || null,
      retardatario: periodo.isRetardatario || false,
      hora_convocacao_inicio: horaConvocacaoInicio,
      hora_convocacao_fim: horaConvocacaoFim,
      ...(Array.isArray(candidatosSlice) && candidatosSlice.length > 0
        ? { candidatos_uuids: candidatosSlice as string[] }
        : {}),
    };
  };

  // Configuração do formulário da agenda
  const defaultValues: IAgendaFields = {
    tipoEscolha: "",
    cargoAgenda: "",
    escolhaEm: null,
    nomeacaoEm: null,
    quantidadeClassificados: null,
    sessao: null,
    horaInicio: null,
    horaFim: null,
  };

  // Função para calcular candidatos já classificados para o cargo atual
  const getCandidatosJaClassificados = () => {
    if (!agendaAberto) return 0;
    return periodosList
      .filter(periodo => periodo.cargo === agendaAberto.cargo.nome)
      .reduce((total, periodo) => total + (periodo.classificacao || 0), 0);
  };

  // Função para obter o limite de candidatos disponíveis (total - já classificados)
  const getMaxCandidatosDisponiveis = () => {
    if (!agendaAberto) return undefined;
    // Se a API informou os candidatos faltantes (após uma agenda ONLINE),
    // considerar esta quantidade como limite para a próxima agenda PRESENCIAL.
    if (typeof candidatosFaltantesCount === "number" && candidatosFaltantesCount >= 0) {
      return candidatosFaltantesCount;
    }
    const totalCandidatos = agendaAberto.cargo.totalCandidatos;
    const jaClassificados = getCandidatosJaClassificados();
    return totalCandidatos - jaClassificados;
  };

  const {
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    trigger,
    formState: { errors: formErrors },
  } = useForm<IAgendaFields>({
    defaultValues,
    resolver: yupResolver(useAgendaSchema(
      getMaxCandidatosDisponiveis, 
      () => isRetardatario,
      () => {
        // Função que será chamada durante a validação
        // Usa watch() para obter os valores atuais do formulário
        const currentValues = watch();
        if (!isRetardatario || currentValues.tipoEscolha !== "PRESENCIAL") {
          return true;
        }
        if (!currentValues.horaInicio || !currentValues.escolhaEm) {
          return true;
        }
        const nomeCargo = agendaAberto?.cargo.nome || '';
        const dataEscolhaFormatada = currentValues.escolhaEm?.format('DD/MM/YYYY');
        const horaInicioRetardatario = currentValues.horaInicio;
        const outrasAgendas = periodosList.filter(periodo => 
          periodo.cargo === nomeCargo &&
          !periodo.isRetardatario &&
          periodo.dataEscolha === dataEscolhaFormatada &&
          periodo.tipoEscolha === "PRESENCIAL" &&
          periodo.horaFim
        );
        if (outrasAgendas.length === 0) {
          return true;
        }
        const toMinutes = (time: string | any) => {
          if (!time) return 0;
          if (typeof time === 'string') {
            const [hours, minutes] = time.split(':').map(Number);
            return hours * 60 + minutes;
          }
          // Se for dayjs
          if (time && typeof time.hour === 'function') {
            return time.hour() * 60 + time.minute();
          }
          return 0;
        };
        const horaInicioRetardatarioMin = toMinutes(horaInicioRetardatario);
        const todasAgendasValidas = outrasAgendas.every(agenda => {
          const horaFimAgendaMin = toMinutes(agenda.horaFim);
          return horaInicioRetardatarioMin >= horaFimAgendaMin;
        });
        return todasAgendasValidas;
      }
    )) as Resolver<IAgendaFields>,
    reValidateMode: "onChange",
    mode: "onChange",
    shouldFocusError: false,
  });

  // Observar valores dos campos
  const watchedFields = watch();

  // Função para verificar se o horário do retardatário é depois de todas as outras agendas
  const verificarHorarioRetardatario = (): boolean => {
    if (!isRetardatario || watchedFields.tipoEscolha !== "PRESENCIAL") {
      return true;
    }
    if (!watchedFields.horaInicio || !watchedFields.escolhaEm) {
      return true;
    }
    const nomeCargo = agendaAberto?.cargo.nome || '';
    const dataEscolhaFormatada = watchedFields.escolhaEm?.format('DD/MM/YYYY');
    const horaInicioRetardatario = watchedFields.horaInicio;
    const outrasAgendas = periodosList.filter(periodo => 
      periodo.cargo === nomeCargo &&
      !periodo.isRetardatario &&
      periodo.dataEscolha === dataEscolhaFormatada &&
      periodo.tipoEscolha === "PRESENCIAL" &&
      periodo.horaFim
    );
    if (outrasAgendas.length === 0) {
      return true;
    }
    const toMinutes = (time: string | any) => {
      if (!time) return 0;
      if (typeof time === 'string') {
        const [hours, minutes] = time.split(':').map(Number);
        return hours * 60 + minutes;
      }
      return time.hour() * 60 + time.minute();
    };
    const horaInicioRetardatarioMin = toMinutes(horaInicioRetardatario);
    return outrasAgendas.every(agenda => {
      const horaFimAgendaMin = toMinutes(agenda.horaFim);
      return horaInicioRetardatarioMin >= horaFimAgendaMin;
    });
  };

  // Função para calcular informações de vagas
  const calcularVagasInfo = (cargos: CargoAdicionado[]) => {
    const totalGeral = cargos.reduce((acc, cargo) => acc + cargo.geral, 0);
    const totalPcd = cargos.reduce((acc, cargo) => acc + cargo.pcd, 0);
    const totalNna = cargos.reduce((acc, cargo) => acc + cargo.nna, 0);

    return {
      totalGeral,
      totalPcd,
      totalNna,
    };
  };

  // Helper function para obter mensagem de erro
  const getErrorMessage = (error: any): string => {
    if (typeof error === 'string') return error;
    if (error?.message) return error.message;
    if (error?.type === 'required') return 'campo obrigatório';
    if (error?.type === 'typeError') return 'campo obrigatório';
    return 'campo obrigatório';
  };

  // Helper function para calcular faixas de classificação por sessão
  const calcularFaixasClassificacao = (quantidadeTotal: number, numeroSessoes: number): number[] => {
    const classificadosPorSessao = Math.floor(quantidadeTotal / numeroSessoes);
    const resto = quantidadeTotal % numeroSessoes;
    const faixas: number[] = [];
    
    for (let i = 0; i < numeroSessoes; i++) {
      const quantidadeNestaSessao = classificadosPorSessao + (i < resto ? 1 : 0);
      faixas.push(quantidadeNestaSessao);
    }
    
    return faixas;
  };

  // Helper function para calcular horários das sessões subsequentes
  const calcularHorariosSessoes = (horaInicio: any, horaFim: any, numeroSessao: number): string => {
    if (!horaInicio || !horaFim) return '';
    
    const diffMinutos = horaFim.diff(horaInicio, 'minute');
    
    const inicioSessao = horaFim.add((numeroSessao - 2) * diffMinutos, 'minute');
    const fimSessao = inicioSessao.add(diffMinutos, 'minute');
    
    return `${inicioSessao.format('HH:mm')} às ${fimSessao.format('HH:mm')}`;
  };

  // Função para verificar se a quantidade de classificados está dentro do limite
  const isQuantidadeValida = () => {
    if (!agendaAberto || isRetardatario) return true;
    
    const quantidadeClassificados = watchedFields.quantidadeClassificados;
    const maxCandidatos = getMaxCandidatosDisponiveis();
    
    if (maxCandidatos !== undefined && maxCandidatos <= 0) {
      return false;
    }
    
    // Se a quantidade excede os disponíveis
    if (maxCandidatos && quantidadeClassificados && quantidadeClassificados > maxCandidatos) {
      return false;
    }
    
    return true;
  };


  // Função para verificar se todos os campos da agenda estão preenchidos
  const isAgendaComplete = () => {
    // Verificar se há um cargo selecionado (agendaAberto)
    if (!agendaAberto) return false;
    
    // Se retardatário estiver marcado, apenas campos básicos são obrigatórios
    if (isRetardatario) {
      const camposBasicos = watchedFields.tipoEscolha && 
                           watchedFields.escolhaEm && 
                           watchedFields.nomeacaoEm;
      
      // Se for Presencial, também precisa dos horários
      if (watchedFields.tipoEscolha === "PRESENCIAL") {
        const temHorarios = watchedFields.horaInicio && watchedFields.horaFim;
        const horarioValido = verificarHorarioRetardatario();
        return camposBasicos && temHorarios && horarioValido;
      }
      
      // Se for Online, não precisa dos horários
      return camposBasicos;
    }
    
    // Para Online (não retardatário): apenas campos básicos são obrigatórios
    if (watchedFields.tipoEscolha === "ONLINE") {
      const camposBasicos = watchedFields.tipoEscolha && 
                            watchedFields.escolhaEm && 
                            watchedFields.nomeacaoEm;
      return Boolean(camposBasicos);
    }
    
    // Se retardatário NÃO estiver marcado, todos os campos são obrigatórios (lógica original)
    const camposObrigatorios = watchedFields.tipoEscolha && 
           watchedFields.escolhaEm && 
           watchedFields.nomeacaoEm && 
           watchedFields.quantidadeClassificados && 
           watchedFields.sessao;
    
    // Se for Presencial, também precisa dos horários
    if (watchedFields.tipoEscolha === "PRESENCIAL") {
      return camposObrigatorios && watchedFields.horaInicio && watchedFields.horaFim;
    }
    
    // Se for Online, não precisa dos horários
    return camposObrigatorios;
  };

  // Função para verificar se o botão "Adicionar período" deve estar habilitado
  const isBotaoAdicionarHabilitado = () => {
    // Verificar se há erros de validação
    const hasErrors = Object.keys(formErrors).length > 0;
    if (hasErrors) {
      return false;
    }
    return isAgendaComplete() && isQuantidadeValida();
  };

  // Função para adicionar período à tabela (apenas localmente)
  const handleAdicionarPeriodo = () => {
    // Verificar se há erros de validação
    const hasErrors = Object.keys(formErrors).length > 0;
    
    if (hasErrors) {
      return;
    }
    
    // Usar o cargo do agendaAberto em vez do watchedFields.cargoAgenda
    const nomeCargo = agendaAberto?.cargo.nome || '';
    
    // Calcular quantidade de classificados por sessão
    const quantidadesPorSessao = calcularFaixasClassificacao(
      watchedFields.quantidadeClassificados || 1, 
      watchedFields.sessao || 1
    );

    // Processar data de escolha baseado no tipo
    let dataEscolhaFormatada: string;
    let dataEscolhaOriginal: any;
    
    if (watchedFields.tipoEscolha === "ONLINE" && Array.isArray(watchedFields.escolhaEm)) {
      const [dataInicio, dataFim] = watchedFields.escolhaEm;
      dataEscolhaFormatada = `${dataInicio?.format('DD/MM/YYYY')} a ${dataFim?.format('DD/MM/YYYY')}`;
      dataEscolhaOriginal = dataInicio;
    } else {
      // Para Presencial, usar data única
      dataEscolhaFormatada = watchedFields.escolhaEm?.format('DD/MM/YYYY');
      dataEscolhaOriginal = watchedFields.escolhaEm;
    }

    // Criar múltiplas entradas baseado no número de sessões
    const novosPeriodos: PeriodoItem[] = [];
    const numeroSessoes = isRetardatario || watchedFields.tipoEscolha === "ONLINE" ? 1 : (watchedFields.sessao || 1);
    
    // Contar quantos períodos retardatários já existem para este cargo
    const periodosRetardatariosExistentes = periodosList.filter(
      p => p.cargo === nomeCargo && p.isRetardatario
    ).length;
    
    for (let i = 0; i < numeroSessoes; i++) {
      const numeroSessaoAtual = i + 1;

      // Determinar o nome da sessão
      let nomeSessao;
      if (watchedFields.tipoEscolha === "ONLINE") {
        nomeSessao = `Sessão ${numeroSessaoAtual}`;
      } else if (isRetardatario) {
        // Garantir nome único para retardatários
        const numeroRetardatario = periodosRetardatariosExistentes + 1;
        nomeSessao = numeroRetardatario === 1 ? "Retardatário" : `Retardatário ${numeroRetardatario}`;
      } else {
        nomeSessao = `Sessão ${numeroSessaoAtual}`;
      }

      // Determinar a quantidade de classificados para esta sessão
      let quantidadeClassificados;
      if (isRetardatario) {
        // Para retardatário, priorizar candidatos faltantes (se informados pela API após agenda ONLINE)
        if (typeof candidatosFaltantesCount === "number") {
          console.log("candidatosFaltantesCount", candidatosFaltantesCount);
          quantidadeClassificados = candidatosFaltantesCount;
        } else {
          console.log("agendaAberto?.cargo.totalCandidatos", agendaAberto?.cargo.totalCandidatos);
          quantidadeClassificados = agendaAberto?.cargo.totalCandidatos || 0;
        }
      } else if (watchedFields.tipoEscolha === "ONLINE") {
        // Para ONLINE, usar o total de candidatos do cargo
        quantidadeClassificados = agendaAberto?.cargo.totalCandidatos || 0;
      } else {
        quantidadeClassificados = quantidadesPorSessao[i];
      }

      // Calcular horário baseado no tipo e número da sessão
      let horario: string;
      let horaInicioCalculada: string | undefined;
      let horaFimCalculada: string | undefined;
      let horaInicioOriginalCalculada: any;
      let horaFimOriginalCalculada: any;
      
      if (watchedFields.tipoEscolha === "PRESENCIAL") {
        // Calcular horários específicos para esta sessão
        if (numeroSessaoAtual === 1) {
          horaInicioCalculada = watchedFields.horaInicio?.format('HH:mm');
          horaFimCalculada = watchedFields.horaFim?.format('HH:mm');
          horaInicioOriginalCalculada = watchedFields.horaInicio;
          horaFimOriginalCalculada = watchedFields.horaFim;
          horario = `${horaInicioCalculada} às ${horaFimCalculada}`;
        } else {
          // Calcular horários para sessões subsequentes
          // Usar clone() para não modificar os objetos dayjs originais
          const diffMinutos = watchedFields.horaFim.diff(watchedFields.horaInicio, 'minute');
          const inicioSessao = watchedFields.horaFim.clone().add((numeroSessaoAtual - 2) * diffMinutos, 'minute');
          const fimSessao = inicioSessao.clone().add(diffMinutos, 'minute');
          
          horaInicioCalculada = inicioSessao.format('HH:mm');
          horaFimCalculada = fimSessao.format('HH:mm');
          horaInicioOriginalCalculada = inicioSessao;
          horaFimOriginalCalculada = fimSessao;
          horario = `${horaInicioCalculada} às ${horaFimCalculada}`;
        }
      } else {
        horario = "Online";
      }

      const novoPeriodo: PeriodoItem = {
        id: Date.now() + i,
        cargo: nomeCargo,
        cargoUuid: agendaAberto?.cargo.uuid,
        classificacao: quantidadeClassificados,
        dataEscolha: dataEscolhaFormatada,
        dataEscolhaOriginal: dataEscolhaOriginal,
        sessao: nomeSessao,
        isRetardatario: isRetardatario,
        numeroSessao: isRetardatario ? undefined : numeroSessaoAtual,
        horario: horario,
        horaInicioOriginal: horaInicioOriginalCalculada,
        horaFimOriginal: horaFimOriginalCalculada,
        horaInicio: horaInicioCalculada,
        horaFim: horaFimCalculada,
        tipoEscolha: watchedFields.tipoEscolha,
        modalidade: watchedFields.tipoEscolha as 'PRESENCIAL' | 'ONLINE' | null,
        processoConvocacaoUuid: uuid,
        escolhaEm: watchedFields.escolhaEm ? (Array.isArray(watchedFields.escolhaEm) ? watchedFields.escolhaEm[0]?.format('YYYY-MM-DD') : watchedFields.escolhaEm.format('YYYY-MM-DD')) : undefined,
        nomeacaoEm: watchedFields.nomeacaoEm ? watchedFields.nomeacaoEm.format('YYYY-MM-DD') : undefined,
      };
      novosPeriodos.push(novoPeriodo);
    }
    setPeriodosList(prev => {
      const novaLista = [...prev, ...novosPeriodos];

      // Agrupar por cargo e depois ordenar cronologicamente dentro de cada grupo
      const periodosAgrupados = novaLista.reduce((grupos, periodo) => {
        const cargo = periodo.cargo;
        if (!grupos[cargo]) {
          grupos[cargo] = [];
        }
        grupos[cargo].push(periodo);
        return grupos;
      }, {} as Record<string, PeriodoItem[]>);

      // Ordenar cada grupo cronologicamente
      Object.keys(periodosAgrupados).forEach(cargo => {
        periodosAgrupados[cargo].sort((a: PeriodoItem, b: PeriodoItem) => {
          const dataA = a.dataEscolhaOriginal;
          const dataB = b.dataEscolhaOriginal;

          if (dataA && dataB) {
            const comparacaoData = dataA.diff(dataB, 'day');
            if (comparacaoData !== 0) {
              return comparacaoData;
            }

            // Se as datas forem iguais, ordena por horário
            const horaA = a.horaInicioOriginal;
            const horaB = b.horaInicioOriginal;

            if (horaA && horaB) {
              return horaA.diff(horaB, 'minute');
            }
          }

          return 0;
        });
      });

      // Reordenar as sessões dentro de cada grupo
      Object.keys(periodosAgrupados).forEach(cargo => {
        let contadorSessaoPresencial = 1;
        let contadorSessaoOnline = 1;
        periodosAgrupados[cargo] = periodosAgrupados[cargo].map((periodo: PeriodoItem) => {
          if (!periodo.isRetardatario && periodo.tipoEscolha === "PRESENCIAL") {
            const periodoAtualizado = {
              ...periodo,
              numeroSessao: contadorSessaoPresencial,
              sessao: `Sessão ${contadorSessaoPresencial}`
            };
            contadorSessaoPresencial++;
            return periodoAtualizado;
          } else if (!periodo.isRetardatario && periodo.tipoEscolha === "ONLINE") {
            const periodoAtualizado = {
              ...periodo,
              numeroSessao: contadorSessaoOnline,
              sessao: `Sessão ${contadorSessaoOnline}`
            };
            contadorSessaoOnline++;
            return periodoAtualizado;
          }
          return periodo;
        });
      });

      // Combinar todos os grupos em uma lista única
      const periodosFinais: PeriodoItem[] = [];
      Object.keys(periodosAgrupados).forEach(cargo => {
        periodosFinais.push(...periodosAgrupados[cargo]);
      });
      return periodosFinais;
    });
    
    // Incrementar contador de sessão apenas se não for retardatário
    if (!isRetardatario) {
      setContadorSessao(prev => prev + numeroSessoes);
    }
    handleReset();
    setIsRetardatario(false);
    setCargoParaExpandir(nomeCargo);
    setAgendaAberto(null);
  };

  const obterCargoCodigo = (periodo: PeriodoItem) =>
    cargosAdicionados.find((c) => c.uuid === periodo.cargoUuid)?.cargo_codigo ||
    cargosAdicionados.find((c) => c.nome === periodo.cargo)?.cargo_codigo;

  const obterPeriodosAlterados = (periodos: PeriodoItem[]) => {
    const iniciaisPorUuid = new Map(
      periodosIniciaisRef.current
        .filter((periodo) => periodo.uuid)
        .map((periodo) => [periodo.uuid as string, toComparablePeriodo(periodo)]),
    );

    return periodos.filter((periodo) => {
      if (!periodo.uuid) return false;
      const inicial = iniciaisPorUuid.get(periodo.uuid);
      if (!inicial) return false;
      return (
        JSON.stringify(toComparablePeriodo(periodo)) !== JSON.stringify(inicial)
      );
    });
  };

  const salvarAgendasNoBackend = async (): Promise<boolean> => {
    if (!uuid || !processoConvocacaoData || periodosList.length === 0) {
      return true;
    }

    try {
      setAgendasLoading(true);
      // Coletar candidatos: se a API informou faltantes, usar esses; senão, todos os candidatos dos cargos
      const todosCandidatos = (candidatosFaltantesUuidsList && candidatosFaltantesUuidsList.length > 0)
        ? candidatosFaltantesUuidsList
        : Array.from(
            new Set(
              cargosAdicionados.flatMap((c) => c.candidatos_uuids || [])
            )
          );

      const periodosParaCriar = periodosList.filter((p) => !p.uuid);
      const periodosAlterados = obterPeriodosAlterados(periodosList);

      if (periodosParaCriar.length === 0 && periodosAlterados.length === 0) {
        return true;
      }

      for (const periodo of periodosAlterados) {
        if (!periodo.uuid) continue;
        await patchAgendaMutation.mutateAsync({
          uuid: periodo.uuid,
          payload: mapPeriodoItemToAgendaCreate(
            periodo,
            undefined,
            undefined,
            obterCargoCodigo(periodo),
          ),
        });
      }

      let periodosAposSalvar = periodosList;

      if (periodosParaCriar.length > 0) {
        const todasAgendas: IAgendaCreate[] = periodosParaCriar.map((periodo, index) =>
          mapPeriodoItemToAgendaCreate(
            periodo,
            index,
            undefined,
            obterCargoCodigo(periodo),
          ),
        );

        const payload = {
          processo_uuid: uuid,
          processo_nome: processoConvocacaoData.concurso_nome || 'Processo de Convocação',
          candidatos_uuids: todosCandidatos,
          agendas: todasAgendas,
        };
        const resultados: IAgenda[] = await postAgendaMutation.mutateAsync(payload);
        periodosAposSalvar = periodosList.map((periodo, index) => {
          if (periodo.uuid) {
            const resultado = resultados.find((r) => r.uuid === periodo.uuid);
            if (resultado) {
              return {
                ...periodo,
                uuid: resultado.uuid,
              };
            }
            return periodo;
          }

          if (resultados[index]) {
            return {
              ...periodo,
              uuid: resultados[index].uuid,
            };
          }
          return periodo;
        });
        setPeriodosList(periodosAposSalvar);
      }

      periodosIniciaisRef.current = periodosAposSalvar.map((periodo) => ({
        ...periodo,
      }));
      setPeriodosBaselineVersion((versao) => versao + 1);

      return true;
    } catch (error: any) {
      console.error('Erro ao salvar agendas:', error);
      notification.error({
        message: 'Erro ao Salvar Agendas',
        description: error?.message || 'Ocorreu um erro ao salvar as agendas. Tente novamente.',
        placement: 'top',
        duration: 3.5,
      });
      return false;
    } finally {
      setAgendasLoading(false);
    }
  };

  const hasEdits = useMemo(() => {
    const iniciais = periodosIniciaisRef.current;
    if (periodosList.some((periodo) => !periodo.uuid)) return true;
    if (iniciais.length !== periodosList.length) return true;

    const chave = (periodo: ReturnType<typeof toComparablePeriodo>) =>
      String(periodo.uuid ?? periodo.id);

    const atuais = periodosList
      .map(toComparablePeriodo)
      .sort((a, b) => chave(a).localeCompare(chave(b)));
    const base = iniciais
      .map(toComparablePeriodo)
      .sort((a, b) => chave(a).localeCompare(chave(b)));

    return JSON.stringify(atuais) !== JSON.stringify(base);
  }, [periodosList, periodosBaselineVersion]);

  // Função para atualizar período na tabela
  const handleUpdatePeriodo = (id: number, updates: Partial<PeriodoItem>) => {
    setPeriodosList(prev => {
      const periodoAtual = prev.find(p => p.id === id);
      if (!periodoAtual) return prev;

      const atualizarPeriodo = (lista: PeriodoItem[]) =>
        lista.map(periodo => (periodo.id === id ? { ...periodo, ...updates } : periodo));

      const deveBalancear =
        updates.classificacao !== undefined &&
        updates.classificacao !== periodoAtual.classificacao &&
        !periodoAtual.isRetardatario &&
        periodoAtual.tipoEscolha === "PRESENCIAL";

      if (!deveBalancear) {
        return atualizarPeriodo(prev);
      }

      const MAX_CANDIDATOS_POR_AGENDA = 30;

      const cargo = cargosAdicionados.find(
        (item) => item.uuid === periodoAtual.cargoUuid || item.nome === periodoAtual.cargo
      );
      const totalCandidatos = cargo?.totalCandidatos ?? 0;

      const sessoesOrdenadas = prev
        .filter(
          (periodo) =>
            periodo.cargo === periodoAtual.cargo &&
            !periodo.isRetardatario &&
            periodo.tipoEscolha === "PRESENCIAL"
        )
        .sort((a, b) => {
          if (a.dataEscolha !== b.dataEscolha) {
            return a.dataEscolha.localeCompare(b.dataEscolha);
          }
          return a.horario.localeCompare(b.horario);
        });

      const idx = sessoesOrdenadas.findIndex((p) => p.id === id);
      if (idx === -1) {
        return atualizarPeriodo(prev);
      }

      const anterior = sessoesOrdenadas[idx];
      const novaClassificacao = updates.classificacao as number;
      // Garantir o teto de 30 aqui também
      const novaClassificacaoLimitada = Math.min(novaClassificacao, MAX_CANDIDATOS_POR_AGENDA);

      // carry > 0: sobrou candidato (precisa adicionar nas próximas)
      // carry < 0: faltou candidato (precisa remover das próximas)
      let carry = (anterior.classificacao ?? 0) - novaClassificacaoLimitada;

      const novosValores = new Map<number, number>();

      for (let i = idx + 1; i < sessoesOrdenadas.length; i++) {
        if (carry === 0) break;

        const sessao = sessoesOrdenadas[i];
        const atual = sessao.classificacao ?? 1;

        if (carry > 0) {
          const espaco = Math.max(0, MAX_CANDIDATOS_POR_AGENDA - atual);
          const add = Math.min(carry, espaco);
          novosValores.set(sessao.id, atual + add);
          carry -= add;
        } else {
          const removivel = Math.max(0, atual - 1);
          const remove = Math.min(-carry, removivel);
          novosValores.set(sessao.id, atual - remove);
          carry += remove;
        }
      }

      // Se ainda sobrar carry, mantém o que deu para fazer (o saveEdit deve impedir casos inválidos)
      // Reforço: se carry > 0 aqui, significa que não coube nas próximas sem passar de 30.
      // Se carry < 0, significa que não foi possível tirar o suficiente das próximas sem cair abaixo de 1.

      return prev.map((periodo) => {
        if (periodo.id === id) {
          return { ...periodo, ...updates, classificacao: novaClassificacaoLimitada };
        }
        if (novosValores.has(periodo.id)) {
          return { ...periodo, classificacao: novosValores.get(periodo.id)! };
        }
        return periodo;
      });
    });
  };

  // Função para remover período da tabela e reordenar sessões
  const handleRemoverPeriodo = async (id: number) => {
    const periodoParaRemover = periodosList.find(p => p.id === id);
    
    // Deletar do backend se tiver UUID
    if (periodoParaRemover?.uuid) {
      try {
        setAgendasLoading(true);
        await deleteAgendaMutation.mutateAsync(periodoParaRemover.uuid);
        
      } catch (error: any) {
        console.error('Erro ao deletar agenda:', error);
        return;
      } finally {
        setAgendasLoading(false);
      }
    }

    setPeriodosList(prev => {
      const periodosRestantes = prev.filter(periodo => periodo.id !== id);
      const sessoesPresenciais = periodosRestantes.filter(p => !p.isRetardatario && p.tipoEscolha === "PRESENCIAL");
      const sessoesOnline = periodosRestantes.filter(p => !p.isRetardatario && p.tipoEscolha === "ONLINE");
      const retardatarios = periodosRestantes.filter(p => p.isRetardatario);
      const sessoesPresenciaisReordenadas = sessoesPresenciais.map((periodo, index) => ({
        ...periodo,
        numeroSessao: index + 1,
        sessao: `Sessão ${index + 1}`
      }));
      const sessoesOnlineReordenadas = sessoesOnline.map((periodo, index) => ({
        ...periodo,
        numeroSessao: index + 1,
        sessao: `Sessão ${index + 1}`
      }));
      const periodosComSessaoReordenada = [...sessoesPresenciaisReordenadas, ...sessoesOnlineReordenadas, ...retardatarios];
      const periodosOrdenados = periodosComSessaoReordenada.sort((a, b) => {
        const dataA = a.dataEscolhaOriginal;
        const dataB = b.dataEscolhaOriginal;
        if (dataA && dataB) {
          const comparacaoData = dataA.diff(dataB, 'day');
          if (comparacaoData !== 0) {
            return comparacaoData;
          }
          const horaA = a.horaInicioOriginal;
          const horaB = b.horaInicioOriginal;
          if (horaA && horaB) {
            return horaA.diff(horaB, 'minute');
          }
        }
        
        return 0;
      });

      let contadorSessaoPresencial = 1;
      let contadorSessaoOnline = 1;
      const periodosComSessaoCronologica = periodosOrdenados.map(periodo => {
        if (!periodo.isRetardatario && periodo.tipoEscolha === "PRESENCIAL") {
          const periodoAtualizado = {
            ...periodo,
            numeroSessao: contadorSessaoPresencial,
            sessao: `Sessão ${contadorSessaoPresencial}`
          };
          contadorSessaoPresencial++;
          return periodoAtualizado;
        } else if (!periodo.isRetardatario && periodo.tipoEscolha === "ONLINE") {
          const periodoAtualizado = {
            ...periodo,
            numeroSessao: contadorSessaoOnline,
            sessao: `Sessão ${contadorSessaoOnline}`
          };
          contadorSessaoOnline++;
          return periodoAtualizado;
        }
        return periodo;
      });
      
      setContadorSessao(Math.max(contadorSessaoPresencial, contadorSessaoOnline));
      
      setTimeout(() => {
        setValue('quantidadeClassificados', watchedFields.quantidadeClassificados);
      }, 0);
      
      return periodosComSessaoCronologica;
    });
  };

  const handleReset = () => {
    reset(defaultValues);
  };

  const limparExpansao = () => {
    setCargoParaExpandir(null);
  };

  const calcularIntervaloClassificacao = (periodo: PeriodoItem): string => {
    if (periodo.isRetardatario) {
      return "-";
    }
    
    const periodosMesmoCargo = periodosList
      .filter(p => p.cargo === periodo.cargo)
      .sort((a, b) => {
        // Ordenar por data e depois por horário
        if (a.dataEscolha !== b.dataEscolha) {
          return a.dataEscolha.localeCompare(b.dataEscolha);
        }
        return a.horario.localeCompare(b.horario);
      });
    
    // Calcular a posição do período atual na lista ordenada
    const indiceAtual = periodosMesmoCargo.findIndex(p => p.id === periodo.id);

    // Somar as quantidades dos períodos anteriores
    let somaAnterior = 0;
    for (let i = 0; i < indiceAtual; i++) {
      somaAnterior += periodosMesmoCargo[i].classificacao || 0;
    }

    const inicio = somaAnterior + 1;
    const fim = somaAnterior + (periodo.classificacao || 0);

    if (inicio === fim) {
      return `${inicio}ª`;
    } else {
      return `${inicio}ª até ${fim}ª`;
    }
  };

  // Função para verificar se o horário já existe na mesma data
  const verificarHorarioExistente = (key: number, horaInicio: string, horaFim: string): boolean => {
    const periodoAtual = periodosList.find(p => p.id === key);
    if (!periodoAtual) return false;

    return periodosList.some(periodo => {
      // Não verificar contra o próprio período
      if (periodo.id === key) return false;
      
      // Verificar se é a mesma data
      if (periodo.dataEscolha !== periodoAtual.dataEscolha) return false;
      
      // Verificar se o horário já existe
      const horarioExistente = periodo.horario;
      if (horarioExistente === "Online") return false; // Online não tem conflito de horário
      
      // Extrair horário existente
      const matchExistente = horarioExistente.match(/(\d{2}:\d{2})\s*às\s*(\d{2}:\d{2})/);
      if (!matchExistente) return false;
      
      const [, inicioExistente, fimExistente] = matchExistente;
      
      // Verificar sobreposição de horários
      const inicio1 = horaInicio;
      const fim1 = horaFim;
      const inicio2 = inicioExistente;
      const fim2 = fimExistente;
      
      // Converte para minutos para facilitar comparação
      const toMinutes = (time: string | number | undefined) => {
        if (!time || typeof time !== 'string') return 0;
        const [hours, minutes] = time.split(':').map(Number);
        return hours * 60 + minutes;
      };
      
      const inicio1Min = toMinutes(inicio1);
      const fim1Min = toMinutes(fim1);
      const inicio2Min = toMinutes(inicio2);
      const fim2Min = toMinutes(fim2);
      
      // Verifica se há sobreposição: um horário começa antes do outro terminar
      return (inicio1Min < fim2Min && fim1Min > inicio2Min);
    });
  };

  // Função para verificar conflito de horário em tempo real
  const verificarConflitoTempoReal = (key: number, horaInicio: string | number | undefined, horaFim: string | number | undefined): boolean => {
    if (!horaInicio || !horaFim || typeof horaInicio !== 'string' || typeof horaFim !== 'string') return false;
    return verificarHorarioExistente(key, horaInicio, horaFim);
  };

  const validarRedistribuicaoClassificacao = useCallback(
    (key: number, periodoDataItem: PeriodoItem, novaClassificacao: number) => {
      if (periodoDataItem?.tipoEscolha !== "PRESENCIAL" || periodoDataItem?.isRetardatario) {
        return { valid: true };
      }

      const classificacaoNumerica = Number(novaClassificacao);
      if (!Number.isFinite(classificacaoNumerica)) {
        return { valid: false };
      }

      if (classificacaoNumerica > MAX_CANDIDATOS_POR_AGENDA) {
        return {
          valid: false,
          message: `Máximo de ${MAX_CANDIDATOS_POR_AGENDA} candidatos por agenda.`,
        };
      }

      const sessoesOrdenadas = ordenarSessoesPresenciais(periodosList, periodoDataItem.cargo);
      const idx = sessoesOrdenadas.findIndex((periodo) => periodo.id === key);
      if (idx === -1) {
        return { valid: true };
      }

      const { valid, carryRestante } = simularRedistribuicaoClassificacao(
        sessoesOrdenadas,
        idx,
        classificacaoNumerica
      );

      if (!valid) {
        if (carryRestante > 0) {
          return { valid: false, message: MENSAGEM_LIMITE_REDISTRIBUICAO };
        }

        return {
          valid: false,
          message: "Valor inválido para redistribuição. Não há candidatos suficientes nas agendas seguintes.",
        };
      }

      return { valid: true };
    },
    [periodosList]
  );

  // Função para verificar se um período está sendo editado
  const isEditing = (record: PeriodoItem) => record.id === editingKey;

  // Função para iniciar edição
  const edit = (record: PeriodoItem) => {
    setEditingKey(record.id);
  };

  // Função para cancelar edição
  const cancelEdit = () => {
    setEditingKey(null);
  };

  // Função para salvar edição (apenas em memória, sem fazer request)
  const saveEdit = (key: number, periodoDataItem: PeriodoItem, values: any) => {
    if (values.classificacao) {
      let cascata:
        | { ok: true; updates: Map<number, ReturnType<typeof buildHorarioFields>> }
        | { ok: false; message: string }
        | null = null;

      // Se for tipo Presencial, verificar horários
      if (periodoDataItem?.tipoEscolha === "PRESENCIAL") {
        if (!values.horaInicio || !values.horaFim) {
          return { success: false, message: 'Horários são obrigatórios para tipo Presencial.' };
        }

        // Intervalo permitido: somente 1h
        const inicio = dayjs(`2000-01-01 ${values.horaInicio}`);
        const fim = dayjs(`2000-01-01 ${values.horaFim}`);
        if (!inicio.isValid() || !fim.isValid() || fim.diff(inicio, "minute") !== 60) {
          return { success: false, message: "Intervalo permitido: somente 1h." };
        }

        cascata = calcularCascataHorarios(
          periodosList,
          key,
          values.horaInicio,
          values.horaFim
        );
        if (!cascata.ok) {
          return { success: false, message: cascata.message };
        }
      }

      const classificacaoNumerica = parseInt(values.classificacao);

      const validacaoRedistribuicao = validarRedistribuicaoClassificacao(
        key,
        periodoDataItem,
        classificacaoNumerica
      );
      if (!validacaoRedistribuicao.valid) {
        return {
          success: false,
          message: validacaoRedistribuicao.message || "Valor inválido para redistribuição.",
        };
      }

      if (cascata?.ok) {
        setPeriodosList((prev) =>
          prev.map((periodo) => {
            const horarioUpdate = cascata!.ok ? cascata.updates.get(periodo.id) : undefined;
            return horarioUpdate ? { ...periodo, ...horarioUpdate } : periodo;
          })
        );
      }

      const updates: Partial<PeriodoItem> = {
        classificacao: classificacaoNumerica,
      };

      if (periodoDataItem?.tipoEscolha !== "PRESENCIAL") {
        updates.horario =
          periodoDataItem?.tipoEscolha === "ONLINE"
            ? "Online"
            : periodoDataItem?.horario || "—";
      }

      handleUpdatePeriodo(key, updates);

      setEditingKey(null);
      return { success: true };
    }
    return { success: false, message: 'Classificação é obrigatória.' };
  };

  const handleSubmitAgenda = async (data: IAgendaFields) => {
    // Aqui você pode adicionar a lógica para processar os dados da agenda
    return data;
  };

  // Função para carregar dados do step anterior (cargos do backend)
  const carregarDadosDoStepAnterior = async () => {
    if (!uuid || !processoConvocacaoData) return;

    try {
      const cargos = await getCargosProcesso(uuid).response;
      const cargosConvertidos: CargoAdicionado[] = cargos.map((cargo: any) => ({
        uuid: cargo.cargo_uuid,
        nome: cargo.cargo_nome,
        cargo_codigo: cargo.cargo_codigo || cargo.codigo_cargo || cargo.codigo || undefined,
        vagas: cargo.vagas || 0,
        geral: cargo.candidatos_geral || 0,
        pcd: cargo.candidatos_pcd || 0,
        nna: cargo.candidatos_nna || 0,
        totalCandidatos: cargo.total_candidatos || 0,
        candidatos_uuids: cargo.candidatos_uuids || [],
      }));

      setCargosAdicionados(cargosConvertidos);
      const novasVagasInfo = calcularVagasInfo(cargosConvertidos);
      setVagasInfo(novasVagasInfo);
    } catch (error: any) {
      console.error('Erro ao carregar cargos do step anterior:', error);
      if (error?.response?.status !== 404) {
        notification.error({
          message: 'Erro ao carregar cargos',
          description: error?.message || 'Não foi possível carregar os cargos do servidor.',
          placement: 'top',
          duration: 3.5,
        });
      }
      setCargosAdicionados([]);
      setVagasInfo({ totalGeral: 0, totalPcd: 0, totalNna: 0 });
    }
  };

  // Carregar dados quando o componente montar e processoConvocacaoData estiver disponível (sem useEffect)
  const carregarStepAnteriorState = useRef<{
    uuid?: string;
    processoUuid?: string;
  }>({});

  const shouldCarregarStepAnterior =
    !!uuid && !!processoConvocacaoData && !processoConvocacaoIsLoading;

  if (shouldCarregarStepAnterior) {
    const processoUuidAtual = processoConvocacaoData?.concurso_uuid || "";
    const depsMudaram =
      carregarStepAnteriorState.current.uuid !== uuid ||
      carregarStepAnteriorState.current.processoUuid !== processoUuidAtual;

    if (depsMudaram) {
      carregarStepAnteriorState.current = {
        uuid,
        processoUuid: processoUuidAtual,
      };
      Promise.resolve().then(() => {
        carregarDadosDoStepAnterior();
      });
    }
  } else if (carregarStepAnteriorState.current.uuid || carregarStepAnteriorState.current.processoUuid) {
    carregarStepAnteriorState.current = {};
  }

  const agendasUuidsString = agendasData?.results 
    ? JSON.stringify(agendasData.results.map(a => a.uuid).sort())
    : null;

  // Sincronizar periodosList com agendasData sem useEffect
  const agendasSyncState = useRef<string | null>(null);

  if (agendasUuidsString !== agendasSyncState.current) {
    agendasSyncState.current = agendasUuidsString;

    if (agendasData?.results && agendasData.results.length > 0) {
      const periodos = agendasData.results.map(mapAgendaToPeriodoItem);

      Promise.resolve().then(() => {
        setPeriodosList((prev) => {
          const currentUuids = new Set(prev.filter((p) => p.uuid).map((p) => p.uuid));
          const newUuids = new Set(periodos.filter((p) => p.uuid).map((p) => p.uuid));

          if (
            currentUuids.size === newUuids.size &&
            currentUuids.size > 0 &&
            [...currentUuids].every((uuid) => newUuids.has(uuid))
          ) {
            return prev;
          }

          periodosIniciaisRef.current = periodos.map((periodo) => ({ ...periodo }));
          return periodos;
        });
        setPeriodosBaselineVersion((versao) => versao + 1);
      });
    } else if (agendasData?.results && agendasData.results.length === 0) {
      Promise.resolve().then(() => {
        setPeriodosList((prev) => {
          const hasExistingWithUuid = prev.some((p) => p.uuid);
          if (hasExistingWithUuid) {
            periodosIniciaisRef.current = [];
            return [];
          }
          return prev;
        });
        setPeriodosBaselineVersion((versao) => versao + 1);
      });
    }
  }

  // Atualizar estado de loading sem useEffect
  const agendasLoadingState = useRef(agendasIsLoading);
  if (agendasLoadingState.current !== agendasIsLoading) {
    agendasLoadingState.current = agendasIsLoading;
    Promise.resolve().then(() => {
      setAgendasLoading(agendasIsLoading);
    });
  }

  // Limpar agenda aberto quando cargo é excluído (sem useEffect)
  const limparAgendaAbertaState = useRef(false);
  if (
    agendaAberto &&
    !cargosAdicionados.find(c => c.uuid === agendaAberto.cargoUuid) &&
    !limparAgendaAbertaState.current
  ) {
    limparAgendaAbertaState.current = true;
    Promise.resolve().then(() => {
      setAgendaAberto(null);
      limparAgendaAbertaState.current = false;
    });
  }

  // Função para lidar com o clique no botão Agendar (apenas abrir card)
  const handleAgendarCargo = (cargoUuid: string) => {
    const cargo = cargosAdicionados.find(c => c.uuid === cargoUuid);
    
    if (cargo) {
      // Sempre abre o card (sobrescreve o anterior se houver)
      setAgendaAberto({
        cargoUuid,
        cargo,
        cargo_codigo: cargo.cargo_codigo || ''
      });
      
      // Definir automaticamente o cargo no formulário
      setValue('cargoAgenda', cargoUuid);
    }
  };

  // Função para fechar o card de agenda
  const handleFecharAgenda = () => {
    setAgendaAberto(null);
  };

  // Função para verificar se há pelo menos 1 período de agenda adicionado
  const temPeriodosAgenda = () => {
    return periodosList.length > 0;
  };


  return {
    processoConvocacaoData,
    processoConvocacaoIsLoading,
    concursoData,
    concursoIsLoading,
    cargosAdicionados,
    vagasInfo,
    handleAgendarCargo,
    agendaAberto,
    handleFecharAgenda,
    // Estados e funções específicas da agenda
    control,
    handleSubmit: handleSubmit(handleSubmitAgenda),
    handleReset,
    formErrors,
    watch,
    setValue,
    trigger,
    dayjs,
    isRetardatario,
    setIsRetardatario,
    periodosList,
    setPeriodosList,
    contadorSessao,
    watchedFields,
    getErrorMessage,
    isAgendaComplete,
    isBotaoAdicionarHabilitado,
    handleAdicionarPeriodo,
    handleRemoverPeriodo,
    handleUpdatePeriodo,
    // Funções de edição e cálculo
    editingKey,
    isEditing,
    edit,
    cancelEdit,
    saveEdit,
    calcularIntervaloClassificacao,
    verificarHorarioExistente,
    verificarConflitoTempoReal,
    validarRedistribuicaoClassificacao,
    // Estados e funções para expansão automática
    cargoParaExpandir,
    limparExpansao,
    agendasLoading,
    salvarAgendasNoBackend,
    hasEdits,
    uuid,
    temPeriodosAgenda,
    candidatosFaltantesCount,
  };
};
