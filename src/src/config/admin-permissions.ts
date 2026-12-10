import { PrismaClient, Prisma } from "@prisma/client";

export type TipoAdministrador =
  | "PRINCIPAL"
  | "SECUNDARIO";

export interface AdministradorAutenticado {
  id: string;
  nome: string;
  email: string;
  tipo: TipoAdministrador;
}

// Identifica o administrador autenticado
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

// Verifica se é o ADM principal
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

// Cria o filtro de clientes autorizados
export function filtroClientesAdministrador(
  administrador: AdministradorAutenticado
): Pick<Prisma.Pix_ClienteWhereInput, "permissoesAdmin"> {

  if (administrador.tipo === "PRINCIPAL") {
    return {};
  }

  return {
    permissoesAdmin: {
      some: {
        adminId: administrador.id
      }
    }
  };
}

// Consulta os IDs dos clientes autorizados
export async function obterClientesAutorizados(
  prisma: PrismaClient,
  administradorId: string
): Promise<string[]> {

  const administrador =
    await identificarAdministrador(
      prisma,
      administradorId
    );

  if (!administrador) {
    return [];
  }

  const clientes =
    await prisma.pix_Cliente.findMany({
      where: filtroClientesAdministrador(
        administrador
      ),
      select: {
        id: true
      }
    });

  return clientes.map(cliente => cliente.id);
}

// Verifica acesso a um cliente específico
export async function podeAcessarCliente(
  prisma: PrismaClient,
  administradorId: string,
  clienteId: string
): Promise<boolean> {

  if (
    typeof clienteId !== "string" ||
    !clienteId
  ) {
    return false;
  }

  const administrador =
    await identificarAdministrador(
      prisma,
      administradorId
    );

  if (!administrador) {
    return false;
  }

  const cliente =
    await prisma.pix_Cliente.findFirst({
      where: {
        AND: [
          { id: clienteId },
          filtroClientesAdministrador(
            administrador
          )
        ]
      },
      select: {
        id: true
      }
    });

  return !!cliente;
}

// Verifica acesso a uma máquina específica
export async function podeAcessarMaquina(
  prisma: PrismaClient,
  administradorId: string,
  maquinaId: string
): Promise<boolean> {

  if (
    typeof maquinaId !== "string" ||
    !maquinaId
  ) {
    return false;
  }

  const administrador =
    await identificarAdministrador(
      prisma,
      administradorId
    );

  if (!administrador) {
    return false;
  }

  const maquina =
    await prisma.pix_Maquina.findFirst({
      where: {
        id: maquinaId,
        cliente: filtroClientesAdministrador(
          administrador
        )
      },
      select: {
        id: true
      }
    });

  return !!maquina;
}

// Libera o acesso de um ADM secundário
export async function liberarClienteAdministrador(
  prisma: PrismaClient,
  solicitanteId: string,
  administradorId: string,
  clienteId: string
): Promise<void> {

  const autorizado =
    await verificarAdmPrincipal(
      prisma,
      solicitanteId
    );

  if (!autorizado) {
    throw new Error("Acesso não autorizado.");
  }

  const administrador =
    await identificarAdministrador(
      prisma,
      administradorId
    );

  if (
    !administrador ||
    administrador.tipo !== "SECUNDARIO"
  ) {
    throw new Error(
      "Administrador secundário inválido."
    );
  }

  if (
    typeof clienteId !== "string" ||
    !clienteId
  ) {
    throw new Error("Cliente inválido.");
  }

  const cliente =
    await prisma.pix_Cliente.findUnique({
      where: {
        id: clienteId
      },
      select: {
        id: true
      }
    });

  if (!cliente) {
    throw new Error("Cliente não encontrado.");
  }

  await prisma.adminClientePermissao.upsert({
    where: {
      adminId_clienteId: {
        adminId: administradorId,
        clienteId: clienteId
      }
    },
    update: {},
    create: {
      adminId: administradorId,
      clienteId: clienteId
    }
  });
}

// Remove o acesso de um ADM secundário
export async function removerClienteAdministrador(
  prisma: PrismaClient,
  solicitanteId: string,
  administradorId: string,
  clienteId: string
): Promise<void> {

  const autorizado =
    await verificarAdmPrincipal(
      prisma,
      solicitanteId
    );

  if (!autorizado) {
    throw new Error("Acesso não autorizado.");
  }

  const administrador =
    await identificarAdministrador(
      prisma,
      administradorId
    );

  if (
    !administrador ||
    administrador.tipo !== "SECUNDARIO"
  ) {
    throw new Error(
      "Administrador secundário inválido."
    );
  }

  if (
    typeof clienteId !== "string" ||
    !clienteId
  ) {
    throw new Error("Cliente inválido.");
  }

  await prisma.adminClientePermissao.deleteMany({
    where: {
      adminId: administradorId,
      clienteId: clienteId
    }
  });
}
