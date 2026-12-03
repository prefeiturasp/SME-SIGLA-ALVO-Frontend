import { Modal, Space, Typography } from "antd";
import styled from "styled-components";
import { AppButton, CardTitle, StyledCardWithoutBorder } from "@/components/ui";
import {
  StepsCards,
  type PassoRetangularItem,
} from "../../../CriarEditarConvocacao/components/StepsCards";

const { Text } = Typography;

const PassosWrapper = styled.div`
  width: 75%;

  @media (max-width: 1200px) {
    width: 100%;
  }
`;

export interface CabecalhoPassosConcursoProps {
  current: number;
  items: PassoRetangularItem[];
  onChange?: (index: number) => void;
  modalAlteracoesAberto?: boolean;
  salvando?: boolean;
  onSalvarAlteracoes?: () => void;
  onDescartarAlteracoes?: () => void;
  onCancelarNavegacao?: () => void;
}

export function CabecalhoPassosConcurso({
  current,
  items,
  onChange,
  modalAlteracoesAberto = false,
  salvando = false,
  onSalvarAlteracoes,
  onDescartarAlteracoes,
  onCancelarNavegacao,
}: CabecalhoPassosConcursoProps) {
  return (
    <>
      <StyledCardWithoutBorder variant="borderless">
        <CardTitle>Configuração do concurso</CardTitle>
        <Text
          type="secondary"
          style={{ display: "block", marginTop: 8, marginBottom: 24 }}
        >
          Preencha as informações de cada etapa para concluir o cadastro do
          concurso.
        </Text>
        <PassosWrapper>
          <StepsCards
            current={current}
            items={items}
            onChange={onChange}
            rotuloConcluido="Preenchido"
          />
        </PassosWrapper>
      </StyledCardWithoutBorder>

      <Modal
        open={modalAlteracoesAberto}
        title="Alterações não salvas"
        onCancel={onCancelarNavegacao}
        footer={
          <Space>
            <AppButton variant="secondary" onClick={onCancelarNavegacao}>
              Cancelar
            </AppButton>
            <AppButton variant="secondary" onClick={onDescartarAlteracoes}>
              Descartar
            </AppButton>
            <AppButton
              variant="primary"
              loading={salvando}
              onClick={onSalvarAlteracoes}
            >
              Salvar
            </AppButton>
          </Space>
        }
      >
        <Text>
          Você fez alterações nesta etapa que ainda não foram salvas. Deseja
          salvar antes de mudar de etapa?
        </Text>
      </Modal>
    </>
  );
}

export default CabecalhoPassosConcurso;
