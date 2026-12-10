import { timingSafeEqual } from "crypto";

// Identifica a base atual para autenticação administrativa.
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

// Obtém a chave exclusiva de autenticação administrativa.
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

// Valida a chave recebida de um serviço autorizado.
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
