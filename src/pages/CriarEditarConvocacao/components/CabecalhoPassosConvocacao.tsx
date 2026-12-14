import { Typography } from "antd";
import { CardTitle, StyledCardWithoutBorder } from "@/components/ui";
import { StepsCards, type PassoRetangularItem } from "./StepsCards";

const { Text } = Typography;

export interface CabecalhoPassosConvocacaoProps {
  current: number;
  items: PassoRetangularItem[];
  onChange?: (index: number) => void;
}

export function CabecalhoPassosConvocacao({
  current,
  items,
  onChange,
}: CabecalhoPassosConvocacaoProps) {
  return (
    <StyledCardWithoutBorder variant="borderless">
      <CardTitle>Processo de convocação de candidatos</CardTitle>
      <Text
        type="secondary"
        style={{ display: "block", marginTop: 8, marginBottom: 24 }}
      >
        Preencha as informações de cada etapa para concluir a convocação.
      </Text>
      <StepsCards current={current} items={items} onChange={onChange} />
    </StyledCardWithoutBorder>
  );
}

export default CabecalhoPassosConvocacao;
