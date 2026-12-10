
import axios from "axios";
import { timingSafeEqual } from "crypto";
import { Request } from "express";

export function obterBaseAtual(): string {
  const base = process.env.IKPAY_BASE_ID;

  if (
  base !== "base1" &&
  base !== "base2" &&
  base !== "base3"
) {
  throw new Error("Servidor não identificado.");
}

  return base;
}

function obterChaveTransferencia(): string {
  const secret = process.env.IKPAY_TRANSFER_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("Chave de transferência inválida.");
  }

  return secret;
}

export function validarTransferencia(
  req: Request
): boolean {
  try {
    const recebido = req.headers["x-ikpay-transfer-secret"];

    if (typeof recebido !== "string") {
      return false;
    }

    const esperado = Buffer.from(
      obterChaveTransferencia(),
      "utf8"
    );

    const informado = Buffer.from(recebido, "utf8");

    if (esperado.length !== informado.length) {
      return false;
    }

    return timingSafeEqual(esperado, informado);

  } catch {
    return false;
  }
}

export async function enviarParaBase2(
  rota: string,
  dados: Record<string, unknown>
) {
  if (obterBaseAtual() !== "base1") {
    throw new Error(
      "Transferência permitida somente a partir da Base 1."
    );
  }

  const destino = process.env.IKPAY_TRANSFER_TARGET_URL;

  if (!destino) {
    throw new Error("Servidor de destino não configurado.");
  }

  const url = new URL(destino);

  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("Endereço de destino inválido.");
  }

  if (!rota.startsWith("/internal/client-transfer/")) {
    throw new Error("Rota de transferência inválida.");
  }

  const resposta = await axios.post(
    `${destino.replace(/\/+$/, "")}${rota}`,
    dados,
    {
      headers: {
        "Content-Type": "application/json",
        "x-ikpay-transfer-secret":
          obterChaveTransferencia()
      },
      timeout: 20000,
      maxRedirects: 0
    }
  );

  return resposta.data;
}
