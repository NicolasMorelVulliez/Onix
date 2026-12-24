# Onix: guía para trabajar

Notion personal de Nico, instalable (PWA). React, TypeScript y Vite; datos locales en Dexie, sincronizados con Firestore; funciones en Vercel.

- **Consulta:** buscá la palabra directo con grep y leé solo ese tramo.
- **Cambio:** leé antes [ESTADO.md](ESTADO.md). Al terminar reescribilo siempre, aunque no haya commit. Si es grande, sumá la skill `proceso`.

## Cada cambio de código, también los chicos
Lo pidió Nico. En orden:
1. `ponytail`: el cambio más chico que resuelva todo.
2. Matt Pocock: `diagnosing-bugs` si es una falla, `tdd` si cambia lógica.
3. pstack: leé `principle-prove-it-works.md` y el que aplique, en `~/proyectos/proceso/pstack/`.
4. Chequeo (ver Comandos).
5. `gstack-review` sobre el diff.
6. `security-audit` solo sobre el diff, sin agentes ni informe.

Arreglá lo que encuentren y repetí el chequeo. Al cerrar, decí qué dio cada paso; si falta una skill, hacelo a mano y avisá.

## Mapa
- `src/lib/`: datos y lógica. `db.ts` (tablas), `pages.ts` (escritura), `sync.ts`, `google.ts`, `ink/` (cuadernos).
- `src/components/`: pantallas, una carpeta por sección. `src/blocks/`: bloques del editor.
- `api/`: funciones de Vercel. `shared/`: lo que usan la app y `api/`.
- `README.md`: secciones y configuración.

## Comandos
- `npm test && npm run lint && npm run build`: el chequeo.
- `npm run dev`: puerto 5173. Sin `.env.local`, solo modo local.
- Publicar, solo con el OK de Nico: el push a `main` despliega Vercel; `npm run deploy` publica la app y las reglas en Firebase, y necesita `.env.production.local`.

## Reglas
- Interfaz en español rioplatense; comentarios y commits en inglés.
- Escribí páginas con las funciones de `pages.ts`. Si escribís directo en Dexie: `updated_at`, `dirty: 1` y `schedulePush()`, o no se sincroniza.
- Cambio de tablas o índices: sumá una `version()` en `db.ts`, no edites las anteriores.
- Accesos: `shared/access.ts` y `firestore.rules` llevan la misma lista; un test los compara.
- Función nueva en `api/`: sumala a `routes` en `vite.config.ts` o no anda en desarrollo. Ahí los imports relativos terminan en `.js`.
- El repo es público: nada de claves ni datos personales. Son datos reales de Nico: no los toques para probar.
