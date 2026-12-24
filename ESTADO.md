# Estado de Onix
*23 de diciembre de 2026*

**En qué quedó:** lo último en `main` es el asistente que carga tareas y eventos (3265ff4). Tests y compilación dan bien; el lint da 25 avisos y ningún error. Se agregaron estas guías.

**Qué sigue:** lo que pida Nico. Pendiente chico: `/api/ai/asistente` falta en `routes` de `vite.config.ts`, así que el asistente no responde con `npm run dev`.

**A confirmar con Nico:** dónde están `.env.local` y `.env.production.local`; en Faro no están. A `.env.example` le faltan variables que usa el código (VAPID, `CRON_SECRET`, `FIREBASE_SERVICE_ACCOUNT`, `ANTHROPIC_API_KEY`).

**No volver a probar:** nada anotado todavía.
