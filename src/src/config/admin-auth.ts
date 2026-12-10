import {
  timingSafeEqual,
  createHmac,
  randomBytes
} from "crypto";

import axios from "axios";
import { PrismaClient } from "@prisma/client";
const axiosAdminAuth = axios.create();

delete axiosAdminAuth.defaults.headers.common["Authorization"];
delete axiosAdminAuth.defaults.headers.common["authorization"];
export type BaseAuthRemota = "base2" | "base3";

const VALIDADE_SOLICITACAO = 30000;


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

// Formato da solicitação interna.
interface SolicitacaoAuthAdmin {
  origem: "base1";
  destino: BaseAuthRemota;
  tipoAdministrador: "PRINCIPAL";
  administradorId: string;
  timestamp: number;
  nonce: string;
}

// Gera a assinatura criptográfica.
function gerarAssinatura(
  dados: SolicitacaoAuthAdmin
): string {
  const conteudo = JSON.stringify([
    "IKPAY_ADMIN_AUTH_V1",
    "POST",
    "/internal/admin-auth/principal",
    dados.origem,
    dados.destino,
    dados.tipoAdministrador,
    dados.administradorId,
    dados.timestamp,
    dados.nonce
  ]);

  return createHmac(
    "sha256",
    Buffer.from(obterChaveAuthAdmin(), "hex")
  )
    .update(conteudo, "utf8")
    .digest("hex");
}

// Valida a assinatura e os dados da solicitação.
export async function validarSolicitacaoAuthAdmin(
  prisma: PrismaClient,
  dados: any,
  assinatura: unknown
): Promise<boolean> {
  const baseAtual = obterBaseAuthAdmin();

  if (
    baseAtual !== "base2" &&
    baseAtual !== "base3"
  ) {
    return false;
  }

  if (
    !dados ||
    dados.origem !== "base1" ||
    dados.destino !== baseAtual ||
    dados.tipoAdministrador !== "PRINCIPAL" ||
    typeof dados.administradorId !== "string" ||
    !dados.administradorId.trim() ||
    dados.administradorId.length > 128 ||
    !Number.isSafeInteger(dados.timestamp) ||
    typeof dados.nonce !== "string" ||
    !/^[a-f0-9]{64}$/.test(dados.nonce) ||
    typeof assinatura !== "string" ||
    !/^[a-f0-9]{64}$/.test(assinatura)
  ) {
    return false;
  }

  const agora = Date.now();

  // Rejeita solicitações expiradas ou fora
  // da tolerância de horário.
  if (
    Math.abs(agora - dados.timestamp) >
    VALIDADE_SOLICITACAO
  ) {
    return false;
  }

  const esperada = Buffer.from(
    gerarAssinatura(dados),
    "hex"
  );

  const recebida = Buffer.from(
    assinatura,
    "hex"
  );

  if (
    esperada.length !== recebida.length ||
    !timingSafeEqual(esperada, recebida)
  ) {
    return false;
  }

  // Remove solicitações expiradas.
await prisma.adminAuthNonce.deleteMany({
  where: {
    expiraEm: {
      lt: new Date(agora)
    }
  }
});

// Confirma novamente a validade antes do registro.
if (
  Math.abs(Date.now() - dados.timestamp) >
  VALIDADE_SOLICITACAO
) {
  return false;
}

// Registra a solicitação de forma persistente.
try {
  await prisma.adminAuthNonce.create({
    data: {
      nonce: dados.nonce,
      expiraEm: new Date(
        dados.timestamp + VALIDADE_SOLICITACAO
      )
    }
  });

  return true;

} catch (erro: any) {
  if (erro?.code === "P2002") {
    return false;
  }

    throw erro;
}
}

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
// Deve ser chamada somente após validar
// as credenciais do ADM principal na Base 1.
export async function autenticarPrincipalNaBase(
  base: BaseAuthRemota,
  administradorId: string
) {
  if (obterBaseAuthAdmin() !== "base1") {
    throw new Error(
      "Somente a Base 1 pode iniciar esta autenticação."
    );
  }

  if (base !== "base2" && base !== "base3") {
    throw new Error("Base de destino inválida.");
  }

  if (
    typeof administradorId !== "string" ||
    !administradorId.trim() ||
    administradorId.length > 128
  ) {
    throw new Error("Administrador inválido.");
  }

  const url = obterUrlBaseAuthAdmin(base);

  const solicitacao: SolicitacaoAuthAdmin = {
    origem: "base1",
    destino: base,
    tipoAdministrador: "PRINCIPAL",
    administradorId,
    timestamp: Date.now(),
    nonce: randomBytes(32).toString("hex")
  };

  const assinatura = gerarAssinatura(solicitacao);

  try {
const resposta = await axiosAdminAuth.post(
  `${url}/internal/admin-auth/principal`,
      solicitacao,
      {
        headers: {
          "Content-Type": "application/json",
          "x-ikpay-admin-auth-signature": assinatura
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

// Autentica o ADM secundário em outra base.
export async function autenticarSecundarioNaBase(
  base: BaseAuthRemota,
  email: string,
  senha: string
) {
  if (obterBaseAuthAdmin() !== "base1") {
    throw new Error(
      "Somente a Base 1 pode iniciar esta autenticação."
    );
  }

  if (base !== "base2" && base !== "base3") {
    throw new Error("Base de destino inválida.");
  }

  if (
    typeof email !== "string" ||
    !email.trim() ||
    typeof senha !== "string" ||
    !senha ||
    Buffer.byteLength(senha, "utf8") > 72
  ) {
    throw new Error("Credenciais inválidas.");
  }

  const url = obterUrlBaseAuthAdmin(base);

  try {
    const resposta = await axiosAdminAuth.post(
      `${url}/login-pessoa`,
      {
        email: email.trim(),
        senha
      },
      {
        headers: {
          "Content-Type": "application/json"
        },
        timeout: 10000,
        maxRedirects: 0
      }
    );

    const dados = resposta.data;

    if (
      !dados ||
      dados.key !== "ADMIN" ||
      dados.tipoAdministrador !== "SECUNDARIO" ||
      typeof dados.email !== "string" ||
      dados.email.trim().toLowerCase() !==
        email.trim().toLowerCase() ||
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
      tipoAdministrador: "SECUNDARIO" as const
    };

  } catch {
    throw new Error(
      `Não foi possível autenticar o ADM secundário na ${base}.`
    );
  }
}
