import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StepActions } from "../StepActions";

const steps = [
  { title: "Dados do processo" },
  { title: "Seleção e configuração dos cargos" },
  { title: "Agendar" },
  { title: "Resumo" },
];

const propsBase = {
  steps,
  next: jest.fn(),
  prev: jest.fn(),
  onCancel: jest.fn(),
  canSalvarEAvancar: true,
  canVoltar: true,
};

describe("StepActions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("nao exibe Salvar fora do modo edicao", () => {
    render(<StepActions {...propsBase} current={0} />);

    expect(screen.queryByRole("button", { name: /^Salvar$/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Salvar e avançar/ })).toBeInTheDocument();
  });

  it("exibe Salvar desabilitado no modo edicao sem alteracoes", () => {
    render(
      <StepActions
        {...propsBase}
        current={1}
        isEdit
        onSalvar={jest.fn()}
        canSalvar={false}
      />,
    );

    expect(screen.getByRole("button", { name: /^Salvar$/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Salvar e avançar/ })).toBeInTheDocument();
  });

  it("habilita Salvar e chama onSalvar quando ha alteracoes", async () => {
    const onSalvar = jest.fn();
    render(
      <StepActions
        {...propsBase}
        current={1}
        isEdit
        onSalvar={onSalvar}
        canSalvar
      />,
    );

    const salvar = screen.getByRole("button", { name: /^Salvar$/ });
    expect(salvar).toBeEnabled();
    await userEvent.click(salvar);
    expect(onSalvar).toHaveBeenCalledTimes(1);
  });

  it("no ultimo passo exibe Finalizar e nao Salvar sem modo edicao", () => {
    render(<StepActions {...propsBase} current={3} />);

    expect(screen.getByRole("button", { name: /Finalizar/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Salvar$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Salvar e avançar/ })).not.toBeInTheDocument();
  });

  it("no ultimo passo em edicao ainda pode exibir Salvar se onSalvar for passado", () => {
    render(
      <StepActions
        {...propsBase}
        current={3}
        isEdit
        onSalvar={jest.fn()}
        canSalvar={false}
      />,
    );

    expect(screen.getByRole("button", { name: /Finalizar/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Salvar$/ })).toBeDisabled();
  });

  it("desabilita Salvar quando temPeriodosAgenda e false", () => {
    render(
      <StepActions
        {...propsBase}
        current={2}
        isEdit
        onSalvar={jest.fn()}
        canSalvar
        temPeriodosAgenda={false}
      />,
    );

    expect(screen.getByRole("button", { name: /^Salvar$/ })).toBeDisabled();
  });
});
