import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { getPostgresSslConfig } from './config/security';
import { getPgPoolOptions } from './config/database';

const pool = new pg.Pool({ 
  connectionString: process.env.DATABASE_URL,
  ssl: getPostgresSslConfig(),
  ...getPgPoolOptions(),
});
// Une connexion coupée par le serveur ne doit pas faire tomber le processus.
pool.on('error', (err) => console.error('[DB] connexion du pool', err.message));
const adapter = new PrismaPg(pool);

export const prisma = new PrismaClient({ adapter });
