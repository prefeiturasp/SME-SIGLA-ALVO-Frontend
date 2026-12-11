import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StepsCards } from "../StepsCards";

const items = [
  { title: "Dados do processo", status: "finish" as const },
  { title: "Seleção e configuração dos cargos" },
  { title: "Agendar", disabled: true },
  { title: "Resumo", disabled: true },
];

describe("StepsCards", () => {
  it("exibe statuses de ativo, concluido e indisponivel", () => {
    render(<StepsCards current={1} items={items} />);

    const passos = screen.getAllByRole("listitem");
    expect(passos).toHaveLength(4);

    expect(within(passos[0]).getByText("Concluído")).toBeInTheDocument();
    expect(within(passos[1]).getByText("Em andamento")).toBeInTheDocument();
    expect(within(passos[1]).getByText("Seleção e configuração dos cargos")).toBeInTheDocument();
    expect(within(passos[2]).getByText("Indisponível")).toBeInTheDocument();
    expect(within(passos[3]).getByText("Indisponível")).toBeInTheDocument();
    expect(passos[1]).toHaveAttribute("aria-current", "step");
  });

  it("exibe disponivel para passos liberados futuros", () => {
    render(
      <StepsCards
        current={0}
        items={[
          { title: "Dados do processo" },
          { title: "Seleção e configuração dos cargos" },
          { title: "Agendar", disabled: true },
        ]}
      />,
    );

    const passos = screen.getAllByRole("listitem");
    expect(within(passos[0]).getByText("Em andamento")).toBeInTheDocument();
    expect(within(passos[1]).getByText("Disponível")).toBeInTheDocument();
    expect(within(passos[2]).getByText("Indisponível")).toBeInTheDocument();
  });

  it("chama onChange ao clicar em passo liberado e ignora bloqueado", async () => {
    const onChange = jest.fn();
    render(<StepsCards current={1} items={items} onChange={onChange} />);

    const passos = screen.getAllByRole("listitem");
    await userEvent.click(passos[0]);
    expect(onChange).toHaveBeenCalledWith(0);

    onChange.mockClear();
    await userEvent.click(passos[2]);
    expect(onChange).not.toHaveBeenCalled();
  });
});
