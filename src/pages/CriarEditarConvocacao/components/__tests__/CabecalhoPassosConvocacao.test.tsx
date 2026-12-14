import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { tokens } from "@/design-system/tokens";
import {
  CabecalhoPassosConvocacao,
  type CabecalhoPassosConvocacaoProps,
} from "../CabecalhoPassosConvocacao";

const theme = { token: tokens.colors };

function renderCabecalho(
  props: Partial<CabecalhoPassosConvocacaoProps> = {},
) {
  const onChange = jest.fn();
  render(
    <ThemeProvider theme={theme as never}>
      <CabecalhoPassosConvocacao
        current={0}
        items={[
          { title: "Dados do processo" },
          { title: "Seleção e configuração dos cargos", disabled: true },
        ]}
        onChange={onChange}
        {...props}
      />
    </ThemeProvider>,
  );
  return onChange;
}

describe("CabecalhoPassosConvocacao", () => {
  it("exibe titulo, descricao e steps cards", () => {
    renderCabecalho();

    expect(
      screen.getByText("Processo de convocação de candidatos"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Preencha as informações de cada etapa para concluir a convocação.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Dados do processo")).toBeInTheDocument();
    expect(screen.getByText("Em andamento")).toBeInTheDocument();
    expect(screen.getByText("Indisponível")).toBeInTheDocument();
  });

  it("propaga onChange do StepsCards", async () => {
    const onChange = renderCabecalho({
      current: 1,
      items: [
        { title: "Dados do processo", status: "finish" },
        { title: "Seleção e configuração dos cargos" },
      ],
    });

    await userEvent.click(screen.getByText("Dados do processo"));
    expect(onChange).toHaveBeenCalledWith(0);
  });
});
