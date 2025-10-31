import { PrismaClient } from '@prisma/client';

/**
 * Single PrismaClient instance across hot reloads to avoid exhausting DB connections.
 * Also supports BOTH named and default import styles:
 *   import { prisma } from '@/lib/prisma'
 *   import prisma from '@/lib/prisma'
 */

type GlobalWithPrisma = typeof globalThis & { __prisma?: PrismaClient };
const g = globalThis as GlobalWithPrisma;

const prismaInstance =
  g.__prisma ??
  new PrismaClient({
    // Use pooled URL for runtime (DATABASE_URL). For migrations use DIRECT_URL in CLI.
    datasources: {
      db: { url: process.env.DATABASE_URL || '' },
    },
    errorFormat: 'pretty',
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  g.__prisma = prismaInstance;
}

export const prisma = prismaInstance;
export default prisma;