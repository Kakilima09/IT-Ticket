# IT Helpdesk

Modern IT ticket rebuild for the legacy Laravel application. This initial scope excludes PAPD, GA, Visa, and AI Assistant.

## Stack

- Next.js App Router
- React and TypeScript
- Fastify and Zod
- PostgreSQL
- Redis
- Docker Compose

## Local Development

```powershell
npm install
docker compose up -d postgres redis
npm run dev -w apps/api
npm run dev -w apps/web
```

The API runs at `http://localhost:4000` and the web application at `http://localhost:3000`.

## Migration

Set `DATABASE_URL` and legacy MariaDB environment variables, then run:

```powershell
npm run migrate -w apps/api
```

Migration covers employees, customers, roles, permissions, categories, tickets, comments, assignments, histories, and attachment metadata. It does not migrate PAPD, GA, Visa, or AI records.
