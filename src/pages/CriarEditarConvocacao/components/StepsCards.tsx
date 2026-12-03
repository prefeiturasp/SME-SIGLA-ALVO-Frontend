import { ArrowRightOutlined, CheckOutlined, LockOutlined } from "@ant-design/icons";
import styled from "styled-components";
import { tokens } from "@/design-system/tokens";

export type PassoRetangularItem = {
  title: string;
  disabled?: boolean;
  status?: "finish" | "wait" | "process" | "error";
};

type EstadoPasso = "ativo" | "concluido" | "disponivel" | "bloqueado";

function estadoDoPasso(
  index: number,
  current: number,
  item: PassoRetangularItem,
): EstadoPasso {
  if (item.disabled) return "bloqueado";
  if (index === current) return "ativo";
  if (item.status === "finish" || index < current) return "concluido";
  return "disponivel";
}

function rotuloStatus(estado: EstadoPasso, rotuloConcluido = "Concluído"): string {
  if (estado === "ativo") return "Em andamento";
  if (estado === "concluido") return rotuloConcluido;
  if (estado === "disponivel") return "Disponível";
  return "Indisponível";
}
const Lista = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  width: 100%;
`;

const CardPasso = styled.button<{ $estado: EstadoPasso }>`
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1 1 0;
  min-width: 220px;
  margin: 0;
  padding: 16px 18px;
  border-radius: ${tokens.borderRadius}px;
  border: 1px solid
    ${({ $estado }) =>
      $estado === "bloqueado"
        ? "#E5E5E5"
        : $estado === "ativo"
          ? tokens.colors.secondary
          : "#D6E4FF"};
  background: ${({ $estado }) =>
    $estado === "ativo" ? "#F5F9FF" : tokens.colors.white};
  cursor: ${({ $estado }) =>
    $estado === "bloqueado" ? "not-allowed" : "pointer"};
  text-align: left;
  font-family: ${tokens.fontFamily};
  transition: border-color 0.15s ease, background 0.15s ease;

  &:focus-visible {
    outline: 2px solid ${tokens.colors.secondary};
    outline-offset: 2px;
  }
`;

const Numero = styled.span<{ $estado: EstadoPasso }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
  border: 1.5px solid
    ${({ $estado }) =>
      $estado === "bloqueado" ? "#D9D9D9" : tokens.colors.secondary};
  background: ${({ $estado }) =>
    $estado === "bloqueado"
      ? tokens.colors.white
      : $estado === "ativo"
        ? tokens.colors.secondary
        : tokens.colors.white};
  color: ${({ $estado }) =>
    $estado === "bloqueado"
      ? "#BFBFBF"
      : $estado === "ativo"
        ? tokens.colors.white
        : tokens.colors.secondary};
`;

const Textos = styled.span`
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 2px;
`;

const TituloPasso = styled.span<{ $estado: EstadoPasso }>`
  font-size: 14px;
  font-weight: 700;
  line-height: 1.3;
  color: ${({ $estado }) =>
    $estado === "bloqueado" ? "#BFBFBF" : tokens.colors.secondary};
`;

const StatusPasso = styled.span<{ $estado: EstadoPasso }>`
  font-size: 12px;
  font-weight: 400;
  line-height: 1.3;
  color: ${({ $estado }) =>
    $estado === "bloqueado" ? "#BFBFBF" : "#8C8C8C"};
`;

const IconeDireita = styled.span<{ $estado: EstadoPasso }>`
  display: inline-flex;
  flex-shrink: 0;
  color: ${({ $estado }) =>
    $estado === "bloqueado" ? "#BFBFBF" : tokens.colors.secondary};
  font-size: 14px;
`;

export interface StepsCardsProps {
  current: number;
  items: PassoRetangularItem[];
  onChange?: (index: number) => void;
  rotuloConcluido?: string;
}

export function StepsCards({
  current,
  items,
  onChange,
  rotuloConcluido = "Concluído",
}: StepsCardsProps) {
  return (
    <Lista role="list">
      {items.map((item, index) => {
        const estado = estadoDoPasso(index, current, item);
        const bloqueado = estado === "bloqueado";

        return (
          <CardPasso
            key={item.title}
            type="button"
            role="listitem"
            $estado={estado}
            disabled={bloqueado}
            aria-current={estado === "ativo" ? "step" : undefined}
            aria-disabled={bloqueado}
            onClick={() => {
              if (bloqueado) return;
              onChange?.(index);
            }}
          >
            <Numero $estado={estado} aria-hidden>
              {estado === "concluido" ? <CheckOutlined /> : index + 1}
            </Numero>
            <Textos>
              <TituloPasso $estado={estado}>{item.title}</TituloPasso>
              <StatusPasso $estado={estado}>
                {rotuloStatus(estado, rotuloConcluido)}
              </StatusPasso>
            </Textos>
            <IconeDireita $estado={estado} aria-hidden>
              {bloqueado ? <LockOutlined /> : <ArrowRightOutlined />}
            </IconeDireita>
          </CardPasso>
        );
      })}
    </Lista>
  );
}

export default StepsCards;
