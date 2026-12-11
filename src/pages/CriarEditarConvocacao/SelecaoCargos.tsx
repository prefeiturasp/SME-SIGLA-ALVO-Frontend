import React from "react";
import { Typography } from "antd";
import BaseTela, { type TitleItem } from "../Base/BaseTela";
import { useNavigate } from "react-router-dom";

import { AppButton } from "@/components/ui";
import { UserSwitchOutlined } from "@ant-design/icons";
import { StepActions } from "./components/StepActions";
import { items, steps } from "./components/StepsNames";
import { CabecalhoPassosConvocacao } from "./components/CabecalhoPassosConvocacao";
import { useNovaConvocacaoCandidatos } from "../Processos/NovaConvocacaoCandidatos/hooks/useNovaConvocacaoCandidatos";
import { StyledCardWithoutBorder } from "@/components/ui";

const { Text } = Typography;

const SelecaoCargos: React.FC = () => {
  const navigate = useNavigate();

  const { isEdit, editData, uuid } = useNovaConvocacaoCandidatos();
  const breadcrumbItems = [
    {
      title: (
        <Text strong style={{ cursor: "pointer" }} onClick={() => navigate("/")}>
          Home
        </Text>
      ),
    },
    {
      title: (
        <Text
          strong
          style={{ cursor: "pointer" }}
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
          style={{ cursor: "pointer" }}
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

  const current = 1;
  const next = () => {
    navigate(`/processos/convocacao/editar/${uuid}/agenda`);
  };

  const prev = () => {
    navigate(`/processos/convocacao/editar/${uuid}/dados-processo`, {
      state: { editData: editData, isViewMode: false },
    });
  };

  return (
    <>
      <BaseTela
        breadcrumbItems={breadcrumbItems}
        title="Nova convocação"
        buttons={
          <AppButton variant="secondary" icon={<UserSwitchOutlined />}>
            Gerenciamento de vagas
          </AppButton>
        }
      >
        <CabecalhoPassosConvocacao current={current} items={items} />

        <StyledCardWithoutBorder
          style={{ marginTop: "1.25rem" }}
          title={steps[current].title}
          variant="borderless"
        >
          <div style={{ lineHeight: "300px", textAlign: "center", marginTop: 20 }}>
            {"escreva seu componente aqui"}
          </div>

          <StepActions
            current={current}
            steps={steps}
            next={next}
            prev={prev}
            onSalvar={() => navigate("/processos/convocacao/")}
            isEdit={isEdit || !!uuid}
            canSalvar={false}
            canSalvarEAvancar
            canVoltar
            onCancel={() => console.log("cancelado!")}
          />
        </StyledCardWithoutBorder>
      </BaseTela>
    </>
  );
};

export default SelecaoCargos;
