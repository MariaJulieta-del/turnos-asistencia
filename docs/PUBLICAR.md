# Publicar (Supabase + Render, planes gratis)

Un solo servicio de Render sirve la app y la API (`/api`). La base vive en Supabase.

## Base (Supabase)

Crear un proyecto **con la «Data API» desactivada** (la app no la usa y, sin reglas por fila, expondría las tablas) y copiar la cadena de conexión **Session pooler** (la directa es solo IPv6).
Agregarle `?sslmode=require`.

## Servicio (Render → New → Web Service)

| Campo | Valor |
|---|---|
| Rama | `feat/version-real` |
| Build Command | `npm ci --include=dev && npx prisma generate --schema packages/db/prisma/schema.prisma && npx prisma migrate deploy --schema packages/db/prisma/schema.prisma && npm run build:web` |
| Start Command | `npm start -w @turnos/api` |
| Variable `DATABASE_URL` | la cadena de Supabase |
| Variable `SERVE_WEB` | `1` |
| Variable `VITE_API_URL` | `/api` |
| Variable `NODE_VERSION` | `22` |

El plan gratis se duerme sin uso: la primera visita tarda cerca de un minuto.
