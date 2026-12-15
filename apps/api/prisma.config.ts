import { defineConfig } from 'prisma/config';

// DATABASE_URL comes from the environment only (hosting "Environment Variables" page, or a local .env).
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
