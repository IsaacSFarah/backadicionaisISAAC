import { timingSafeEqual } from "crypto";
import axios from "axios";

// Identifica a base atual.
export function obterBaseAuthAdmin(): string {
  const base = process.env.IKPAY_BASE_ID?.trim();

  if (
    base !== "base1" &&
    base !== "base2" &&
    base !== "base3"
  ) {
    throw new Error(
      "Base de autenticação administrativa inválida."
    );
  }

  return base;
}

// Obtém a chave exclusiva de autenticação.
export function obterChaveAuthAdmin(): string {
  const chave = process.env.IKPAY_ADMIN_AUTH_SECRET;

  if (
    typeof chave !== "string" ||
    !/^[a-fA-F0-9]{64}$/.test(chave)
  ) {
    throw new Error(
      "Chave de autenticação administrativa não configurada."
    );
  }

  return chave;
}

// Valida a chave recebida.
export function validarChaveAuthAdmin(
  chaveRecebida: unknown
): boolean {
  if (typeof chaveRecebida !== "string") {
    return false;
  }

  const chaveConfigurada = obterChaveAuthAdmin();

  const esperada = Buffer.from(chaveConfigurada, "utf8");
  const recebida = Buffer.from(chaveRecebida, "utf8");

  if (esperada.length !== recebida.length) {
    return false;
  }

  return timingSafeEqual(esperada, recebida);
}

// Bases disponíveis para autenticação remota.
export type BaseAuthRemota = "base2" | "base3";

// Obtém o endereço configurado da base.
function obterUrlBaseAuthAdmin(
  base: BaseAuthRemota
): string {
  const endereco =
    base === "base2"
      ? process.env.IKPAY_ADMIN_AUTH_BASE2_URL
      : process.env.IKPAY_ADMIN_AUTH_BASE3_URL;

  if (!endereco) {
    throw new Error(
      "Servidor de autenticação não configurado."
    );
  }

  const url = new URL(endereco.trim());

  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  ) {
    throw new Error(
      "Endereço de autenticação inválido."
    );
  }

  return url.origin;
}

// Solicita o token do ADM principal em outra base.
// Deve ser chamada somente após autenticar o ADM principal.
export async function autenticarPrincipalNaBase(
  base: BaseAuthRemota
) {
  if (obterBaseAuthAdmin() !== "base1") {
    throw new Error(
      "Somente a Base 1 pode iniciar esta autenticação."
    );
  }

  if (base !== "base2" && base !== "base3") {
    throw new Error("Base de destino inválida.");
  }

  const url = obterUrlBaseAuthAdmin(base);

  try {
    const resposta = await axios.post(
      `${url}/internal/admin-auth/principal`,
      {
        tipoAdministrador: "PRINCIPAL"
      },
      {
        headers: {
          "Content-Type": "application/json",
          "x-ikpay-admin-auth-secret":
            obterChaveAuthAdmin()
        },
        timeout: 10000,
        maxRedirects: 0
      }
    );

    const dados = resposta.data;

    if (
      !dados ||
      dados.key !== "ADMIN" ||
      dados.tipoAdministrador !== "PRINCIPAL" ||
      dados.servidorId !== base ||
      typeof dados.id !== "string" ||
      !dados.id ||
      typeof dados.token !== "string" ||
      !dados.token
    ) {
      throw new Error(
        "Resposta de autenticação inválida."
      );
    }

    return {
      id: dados.id,
      servidorId: base,
      token: dados.token,
      tipoAdministrador: "PRINCIPAL" as const
    };

  } catch {
    throw new Error(
      `Não foi possível autenticar o ADM principal na ${base}.`
    );
  }
}
