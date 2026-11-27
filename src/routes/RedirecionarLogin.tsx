import { useEffect } from "react";
import { redirecionarParaLogin } from "../utils/autenticacao";

/** Rota /login (basename /alvo) → login do portal SIGLA. */
export default function RedirecionarLogin() {
  useEffect(() => {
    redirecionarParaLogin();
  }, []);

  return null;
}
