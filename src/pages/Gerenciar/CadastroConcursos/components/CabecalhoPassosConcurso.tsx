import { useEffect, useState } from "react";
import { Modal, Typography } from "antd";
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
  isEdicao?: boolean;
  exibirAlertaBloqueado?: boolean;
}

export function CabecalhoPassosConcurso({
  current,
  items,
  onChange,
  isEdicao = false,
  exibirAlertaBloqueado = false,
}: CabecalhoPassosConcursoProps) {
  const [modalAberto, setModalAberto] = useState(false);

  useEffect(() => {
    if (isEdicao && exibirAlertaBloqueado) {
      setModalAberto(true);
    }
  }, [isEdicao, exibirAlertaBloqueado]);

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
            rotuloConcluido={isEdicao ? "Preenchido" : "Disponível"}
          />
        </PassosWrapper>
      </StyledCardWithoutBorder>

      <Modal
        open={modalAberto}
        title="Alguns dados deste concurso não podem mais ser alterados"
        onCancel={() => setModalAberto(false)}
        centered
        footer={
          <AppButton variant="primary" onClick={() => setModalAberto(false)}>
            Continuar
          </AppButton>
        }
      >
        <Text>
          Como este concurso já possui convocações registradas, o código e a
          descrição do cargo foram bloqueados para preservar a integridade das
          informações relacionadas às convocações já realizadas.
        </Text>
      </Modal>
    </>
  );
}

export default CabecalhoPassosConcurso;
