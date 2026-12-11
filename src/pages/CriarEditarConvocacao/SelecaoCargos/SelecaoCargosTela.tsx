import React from "react";
import {
  Typography,
  Row,
  Col,
  Select,
  Divider,
  Table,
  Form,
  message,
} from "antd";
import { SearchOutlined, UserSwitchOutlined } from "@ant-design/icons";
import Diversity3Icon from '@mui/icons-material/Diversity3';
import StreetviewIcon from '@mui/icons-material/Streetview';
import AccessibleIcon from '@mui/icons-material/Accessible';
import BaseTela, { type TitleItem } from "../../Base/BaseTela";
import { useNavigate } from "react-router-dom";
import { StepActions } from "../components/StepActions";
import { steps } from "../components/StepsNames";
import { useConvocacaoSteps } from "../components/useConvocacaoSteps";
import { CabecalhoPassosConvocacao } from "../components/CabecalhoPassosConvocacao";
import BuscarCandidatosModal from "./BuscarCandidatosModal";
import { useSelecaoCargo } from "./hooks/useSelecaoCargo";
import { AppButton, AppIconButton, DeleteActionIcon, EditActionIcon, AppFormItem, StyledSelect, StyledCardWithoutBorder } from '@/components/ui';
import {
  StyledCardAmpla,
  StyledCardNNA,
  StyledCardPCD,
  commonStyles,
  inlineStyles,
  processInfoStyles,
} from "@/components/ui";
import dayjs from "dayjs";
import { useGetPermissions } from "../../../routes/PermissionContextGuard";
import { usePatchPassoProcessoConvocacao } from "../hooks/usePatchPassoProcessoConvocacao";

const { Text } = Typography;
const { Option } = Select;


const SelecaoCargos: React.FC = () => {
  const navigate = useNavigate();
  const { can } = useGetPermissions();
  const canChangeProcessoConvocacao = can("change_processoconvocacao");
  const canAddImportacaoArquivoVagas = can("add_importacaoarquivovagas");

  const {
    processoConvocacaoData,
    cargoSelecionado,
    cargosDisponiveis,
    concursoIsLoading,
    handleCargoChange,
    modalSelecionarCandidatosVisible,
    handleBuscarCandidatos,
    handleCloseModalSelecionarCandidatos,
    handleCandidatosSelecionados,
    cargosAdicionados,
    ultimoCargoSelecionado,
    vagasInfo,
    handleEditarCargo,
    handleExcluirCargo,
    salvarCargosNoBackend,
    convocarCandidatosHabilitados,
    handleCandidatosUuidsChange,
    uuid,
    hasEdits,
  } = useSelecaoCargo();
  const patchPassoProcessoConvocacaoMutation = usePatchPassoProcessoConvocacao();
  const isEdit = !!uuid;
  const breadcrumbItems = [
    {
      title: (
        <Text
          strong
          style={inlineStyles.breadcrumbItem}
          onClick={() => navigate("/")}
        >
          Home
        </Text>
      ),
    },
    {
      title: (
        <Text
          strong
          style={inlineStyles.breadcrumbItem}
          onClick={() => navigate("/processos")}
        >
          Processos
        </Text>
      ),
    },
    {
      title: (
        <Text
          strong
          style={inlineStyles.breadcrumbItem}
          onClick={() => navigate("/processos/convocacao")}
        >
          Convocação de candidatos
        </Text>
      ),
    },
    {
      title: isEdit ? "Editar Convocação" : "Nova Convocação",
    },
  ] as TitleItem[];

  const current=1;
  const { passoAtual, stepItems, handleStepChange, markStepCompleted } = useConvocacaoSteps({
    uuid,
    currentStepIndex: current,
    passoAtualBackend: processoConvocacaoData?.passo,
    hasEdits,
    onUnsavedChangesWarning: () =>
      message.warning("Salve as alterações antes de navegar entre as etapas."),
    onNavigate: (path) => navigate(path),
  });

 
  const next = async () => {
    const sucesso = await salvarCargosNoBackend();
    if (sucesso) {
      if (!uuid) return;
      // Coletar todos os UUIDs de todos os cargos para convocar
      const todosCandidatosUuids = cargosAdicionados
        .flatMap(cargo => cargo.candidatos_uuids || [])
        .filter((uuid, index, self) => self.indexOf(uuid) === index); // remover duplicatas
      await convocarCandidatosHabilitados(todosCandidatosUuids, true);
      const passoAtualizado = Math.max(passoAtual, 2) as 1 | 2 | 3 | 4;
      await patchPassoProcessoConvocacaoMutation.mutateAsync({ processoUuid: uuid, passo: passoAtualizado });
      markStepCompleted(2);
      navigate(`/processos/convocacao/editar/${uuid}/agenda`);
    }
  };

  const salvar = async () => {
    const sucesso = await salvarCargosNoBackend();
    if (sucesso) {
      message.success("Alterações salvas com sucesso.");
      navigate("/processos/convocacao/");
    }
  };

  const prev = () => {
    navigate(`/processos/convocacao/editar/${uuid}/dados-processo`)
  };
  const cancel = () => {
    navigate("/processos/convocacao/")
  };
  
  const formatDate = (value?: string) => {
    if (!value) return '—';
    const d = dayjs(value);
    return d.isValid() ? d.format('DD/MM/YYYY') : '—';
  };

  const formatTipoEscolha = (value?: string) => {
    if (!value) return '—';
    const map: Record<string, string> = {
      NOVA_AUTORIZACAO: 'Nova Autorização',
      ESCOLHA: 'Escolha',
    };
    if (map[value]) return map[value];
    return value
      .toLowerCase()
      .split('_')
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(' ');
  };

  return (
    <>
      <BaseTela
        breadcrumbItems={breadcrumbItems}
        title="Nova convocação"
        buttons={
          <AppButton
            variant="secondary"
            icon={<UserSwitchOutlined />}
            disabled={!canAddImportacaoArquivoVagas}
            onClick={() => navigate('/processos/gerenciamento-vagas')}
          >
            Gerenciamento de vagas
          </AppButton>
        }
      >
        <CabecalhoPassosConvocacao
          current={current}
          items={stepItems}
          onChange={handleStepChange}
        />

        <StyledCardWithoutBorder
          style={{ marginTop: "1.25rem" }}
          title="Dados do processo"
          variant="borderless"
        >
          <div>
            <Row gutter={[16, 16]}>
              <Col span={8}>
                <div style={processInfoStyles.container}>
                  <Text strong style={processInfoStyles.label}>
                    Concurso:
                  </Text>
                  <Text style={processInfoStyles.value}>
                    {processoConvocacaoData?.concurso_nome || 'Carregando...'}
                  </Text>
                </div>
              </Col>
              <Col span={8}>
                <div style={processInfoStyles.container}>
                  <Text strong style={processInfoStyles.label}>
                    Data da convocação:
                  </Text>
                  <Text style={processInfoStyles.value}>
                    {processoConvocacaoData?.data_convocacao ? formatDate(processoConvocacaoData.data_convocacao) : 'Carregando...'}
                  </Text>
                </div>
              </Col>
              <Col span={8}>
                <div style={processInfoStyles.container}>
                  <Text strong style={processInfoStyles.label}>
                    Tipo de Escolha:
                  </Text>
                  <Text style={processInfoStyles.value}>
                    {processoConvocacaoData?.tipo_escolha ? formatTipoEscolha(processoConvocacaoData.tipo_escolha) : 'Carregando...'}
                  </Text>
                </div>
              </Col>
              <Col span={8}>
                <div style={processInfoStyles.container}>
                  <Text strong style={processInfoStyles.label}>
                    Data corte de vagas:
                  </Text>
                  <Text style={processInfoStyles.value}>
                    {processoConvocacaoData?.data_corte_vagas ? formatDate(processoConvocacaoData.data_corte_vagas) : 'Carregando...'}
                  </Text>
                </div>
              </Col>
              <Col span={16}>
                <div style={processInfoStyles.container}>
                  <Text strong style={processInfoStyles.label}>
                    Descrição:
                  </Text>
                  <Text style={processInfoStyles.value}>
                    {processoConvocacaoData?.descricao || 'Carregando...'}
                  </Text>
                </div>
              </Col>
            </Row>
          </div>
        </StyledCardWithoutBorder>

        <StyledCardWithoutBorder
          style={inlineStyles.marginTop}
          styles={{ body: { paddingTop: 8 }, header: { borderBottom: 'none' } }}
          title={
            <Text style={inlineStyles.tableTitleWithFont}>
              Seleção e configuração do(s) cargo(s)
            </Text>
          }
          variant="borderless"
        >
            <Row gutter={[16, 16]} align="bottom">
              <Col xs={24} md={12}>
                <Form layout="vertical">
                  <AppFormItem label="Cargo">
                    <StyledSelect
                      placeholder={concursoIsLoading ? "Carregando cargos..." : "Selecione o cargo"}
                      onChange={(value) => handleCargoChange(value as string)}
                      loading={concursoIsLoading}
                      disabled={concursoIsLoading}
                    >
                      {cargosDisponiveis.map((cargo) => (
                        <Option key={cargo.value} value={cargo.value}>
                          {cargo.label}
                        </Option>
                      ))}
                    </StyledSelect>
                  </AppFormItem>
                </Form>
              </Col>
              <Col xs={24} md={12} style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-start' }}>
                <AppButton
                  icon={<SearchOutlined />}
                  onClick={handleBuscarCandidatos}
                  disabled={!cargoSelecionado && cargosAdicionados.length === 0}
                  style={{ marginBottom: 3 }}
                >
                  Buscar candidatos
                </AppButton>
              </Col>
            </Row>
          

          {/* Cards dinâmicos - aparecem apenas após adicionar cargos */}
          {cargosAdicionados.length > 0 && (
            <>
              
              <Row gutter={0} justify="start" align="top" style={{ marginTop: 20 }}>
                <Col xs={24} md={12} style={inlineStyles.colNoPadding}>
                  <Row gutter={0} justify="start">
                    <Col style={inlineStyles.colNoPadding}>
                      <div style={inlineStyles.cardsContainer}>
                        <StyledCardAmpla styles={{ body: { padding: 0 } }}>
                          <div style={commonStyles.cardContainer}>
                            <Diversity3Icon style={commonStyles.cardIcon} />
                            <div style={commonStyles.cardNumber}>
                              {vagasInfo.totalGeral}
                            </div>
                            <div style={commonStyles.cardLabel}>Ampla</div>
                          </div>
                        </StyledCardAmpla>
                        <StyledCardNNA styles={{ body: { padding: 0 } }}>
                          <div style={commonStyles.cardContainer}>
                            <StreetviewIcon style={commonStyles.cardIcon} />
                            <div style={commonStyles.cardNumber}>
                              {vagasInfo.totalNna}
                            </div>
                            <div style={commonStyles.cardLabel}>NNA</div>
                          </div>
                        </StyledCardNNA>
                        <StyledCardPCD styles={{ body: { padding: 0 } }}>
                          <div style={commonStyles.cardContainer}>
                            <AccessibleIcon style={commonStyles.cardIcon} />
                            <div style={commonStyles.cardNumber}>
                              {vagasInfo.totalPcd}
                            </div>
                            <div style={commonStyles.cardLabel}>PcD</div>
                          </div>
                        </StyledCardPCD>
                      </div>
                    </Col>
                  </Row>
                </Col>
              </Row>

              {/* Tabela de resumo */}
              <Divider style={inlineStyles.dividerMargin} />
              <Table
                dataSource={cargosAdicionados.map((cargo, index) => ({
                  key: index,
                  cargo_nome: cargo.cargo_nome,
                  quantidadeVagas: cargo.vagas,
                  autorizacoes: 0,
                  candidatos: cargo.totalCandidatos,
                  uuid: cargo.uuid,
                  cargoData: cargo,
                }))}
                columns={[
                  {
                    title: <span style={commonStyles.tableHeader}>Cargo</span>,
                    dataIndex: 'cargo_nome',
                    key: 'cargo_nome',
                    align: 'center' as const,
                  },
                  {
                    title: <span style={commonStyles.tableHeader}>Vagas</span>,
                    dataIndex: 'quantidadeVagas',
                    key: 'quantidadeVagas',
                    align: 'center' as const,
                    sorter: (a: any, b: any) => a.quantidadeVagas - b.quantidadeVagas,
                  },
                  {
                    title: <span style={commonStyles.tableHeader}>Autorizações</span>,
                    dataIndex: 'autorizacoes',
                    key: 'autorizacoes',
                    align: 'center' as const,
                    sorter: (a: any, b: any) => a.autorizacoes - b.autorizacoes,
                  },
                  {
                    title: <span style={commonStyles.tableHeader}>Candidatos</span>,
                    dataIndex: 'candidatos',
                    key: 'candidatos',
                    align: 'center' as const,
                    sorter: (a: any, b: any) => a.candidatos - b.candidatos,
                  },
                  {
                    title: <span style={commonStyles.tableHeader}>Ações</span>,
                    key: 'acoes',
                    width: 120,
                    align: 'center' as const,
                    render: (_: any, record: any) => (
                      <div style={inlineStyles.tableActions}>
                        <AppIconButton
                          type="link"
                          tooltip="Editar"
                          icon={<EditActionIcon />}
                          onClick={() => handleEditarCargo(record.cargoData)}
                        />
                        <AppIconButton
                          type="link"
                          tooltip="Excluir"
                          icon={<DeleteActionIcon />}
                          onClick={() => handleExcluirCargo(record.uuid, record.cargoData.candidatos_uuids, record.cargoData.cargo_uuid)}
                        />
                      </div>
                    ),
                  },
                ]}
                pagination={false}
                size="middle"
                bordered
                rowClassName={(_, index?: number) =>
                  (index || 0) % 2 === 0 ? "row-white" : "row-gray"
                }
                components={{
                  header: {
                    cell: (props: any) => (
                      <th {...props} style={{ 
                        ...props.style, 
                        ...inlineStyles.tableHeaderCell
                      }} />
                    ),
                  },
                }}
              />
            </>
          )}

          <Divider style={inlineStyles.dividerBottomMargin} />
          
          <StepActions
            current={current}
            steps={steps}
            next={next}
            prev={prev}
            onSalvar={salvar}
            isEdit={isEdit}
            canSalvar={canChangeProcessoConvocacao && hasEdits}
            canSalvarEAvancar={canChangeProcessoConvocacao && cargosAdicionados.length > 0}
            canVoltar={canChangeProcessoConvocacao}
            onCancel={cancel}
          />
        </StyledCardWithoutBorder>

        {cargoSelecionado && (
          <BuscarCandidatosModal
            visible={modalSelecionarCandidatosVisible}
            onClose={handleCloseModalSelecionarCandidatos}
            concurso={processoConvocacaoData?.concurso_nome || "Carregando..."}
            concursoValue={processoConvocacaoData?.concurso_uuid || ""}
            cargo={cargosDisponiveis.find(c => c.value === cargoSelecionado)?.label || "Cargo"}
            cargoCodigo={cargosDisponiveis.find(c => c.value === cargoSelecionado)?.codigo}
            cargoUuid={cargoSelecionado}
            processoUuid={processoConvocacaoData?.uuid}
            tipoEscolha={processoConvocacaoData?.tipo_escolha}
            cargoEmEdicao={ultimoCargoSelecionado ? {
              geral: ultimoCargoSelecionado.candidatos_geral,
              pcd: ultimoCargoSelecionado.candidatos_pcd,
              nna: ultimoCargoSelecionado.candidatos_nna
            } : null}
            onCandidatosSelecionados={handleCandidatosSelecionados}
            onCandidatosUuidsChange={handleCandidatosUuidsChange}
          />
        )}
      </BaseTela>
    </>
  );
};

export default SelecaoCargos;
