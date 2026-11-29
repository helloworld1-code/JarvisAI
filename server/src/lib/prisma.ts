import { PrismaPg } from '@prisma/adapter-pg';

import { env } from '../env.js';
import { PrismaClient } from '../generated/prisma/client.js';

/** One database client for the whole API (Prisma 7 connects through the pg driver adapter) */
export const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });
