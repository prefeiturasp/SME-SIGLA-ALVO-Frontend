import { Typography } from "antd";
import styled from "styled-components";
import { CardTitle, StyledCardWithoutBorder } from "@/components/ui";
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
}

export function CabecalhoPassosConcurso({
  current,
  items,
  onChange,
}: CabecalhoPassosConcursoProps) {
  return (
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
  );
}

export default CabecalhoPassosConcurso;
