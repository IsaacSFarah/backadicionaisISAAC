import { PrismaClient } from "@prisma/client";

export type TipoAdministrador =
  | "PRINCIPAL"
  | "SECUNDARIO";

export interface AdministradorAutenticado {
  id: string;
  nome: string;
  email: string;
  tipo: TipoAdministrador;
}

export async function identificarAdministrador(
  prisma: PrismaClient,
  administradorId: string
): Promise<AdministradorAutenticado | null> {

  if (
    typeof administradorId !== "string" ||
    !administradorId
  ) {
    return null;
  }

  const emailPrincipal =
    process.env.IKPAY_ADM_PRINCIPAL_EMAIL?.trim();

  if (!emailPrincipal) {
    throw new Error(
      "ADM principal não configurado."
    );
  }

  const administrador =
    await prisma.pix_Pessoa.findUnique({
      where: {
        id: administradorId
      },
      select: {
        id: true,
        nome: true,
        email: true
      }
    });

  if (!administrador) {
    return null;
  }

  return {
    id: administrador.id,
    nome: administrador.nome,
    email: administrador.email,
    tipo:
      administrador.email === emailPrincipal
        ? "PRINCIPAL"
        : "SECUNDARIO"
  };
}

export async function verificarAdmPrincipal(
  prisma: PrismaClient,
  administradorId: string
): Promise<boolean> {

  const administrador =
    await identificarAdministrador(
      prisma,
      administradorId
    );

  return administrador?.tipo === "PRINCIPAL";
}
