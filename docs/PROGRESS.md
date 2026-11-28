# Avance del proyecto Umbral

Registro de trabajo por fases. Se actualiza al cerrar cada bloque. Las decisiones viven en [`decisions/decisions.md`](decisions/decisions.md).

## Restricciones de ejecución

- Todo lo que requiere cuentas o intervención del usuario va al final (pedido explícito del usuario): Supabase, Cloudflare, Groq, Sentry, PostHog, Langfuse, despliegue, licencia de las ilustraciones de los guías, renders de Unity. La guía paso a paso está en [`DEPLOY.md`](DEPLOY.md).
- Mientras tanto todo corre en local: `pnpm dev` levanta la web y la API (Hono montada en Vite) con `@umbral/demo-content` y el proveedor de IA local determinista.
- Sin commits ni push hasta que el usuario lo pida.
- Sin Docker: migraciones y RLS se prueban con PGlite (Postgres en WASM).
- pnpm 12 con `minimumReleaseAge` de 3 días; scripts de instalación de esbuild y workerd denegados.

## Estado verificado (27/11/2026)

| Verificación | Resultado |
|---|---|
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck` | Sin errores (10/10 paquetes) |
| `pnpm test` | 199 pruebas en 24 archivos, incluidas 18 de RLS contra PGlite |
| `pnpm evals` | 19 de 19 |
| `pnpm test:e2e` (Edge local, escritorio y móvil) | 13 de 13 |

No verificado todavía: Lighthouse CI (configurado, corre en GitHub Actions), WebXR en un visor real, el repositorio de Supabase contra un proyecto real, los scripts de Unity compilados en el editor.

## Fases

### F0 · Base del monorepo ✅
- [x] pnpm 12, Turborepo, TypeScript 6.0 (TS 7 aún no es compatible con typescript-eslint), ESLint 10, Prettier, Vitest 5

### F1 · Datos y multi-cliente ✅
- [x] `@umbral/schema`: Zod para tenant, tour, escena, hotspot, producto, avatar, documento publicado y contrato del chat
- [x] Migraciones `core` y `studio`: tablas, roles, RLS, publicación versionada, rollback, invitaciones con correo, protección del último propietario, bucket `tours` de Storage por carpeta de cliente (solo WebP o JPEG de hasta 5 MB), pgvector, usage_events
- [x] 18 pruebas de aislamiento con PGlite (`supabase/tests/rls.test.ts`)
- [x] `@umbral/demo-content`: Casa Lumen (showroom) y Museo Arcilla, 3 avatares cada uno, huecos de información deliberados; `supabase/seed.sql` generado

### F2 · Visor 360 ✅ (`@umbral/viewer-core`)
- [x] Matemática y convención de cubemap compartida con el pipeline, cámara con inercia, input (mouse, touch, pinch, teclado)
- [x] Tiles multiresolución con LOD por densidad de pantalla, prioridad por vista, LRU y `dispose()`
- [x] Hotspots DOM posicionados por el motor, transición «avance hacia el punto» con dip
- [x] WebXR con sprites y rayo del mando (sin probar en dispositivo real)

### F3 · Pipeline de panoramas ✅
- [x] `tools/pano-pipeline` (sharp): ~5 s por panorama 8K, 126 tiles, 3 niveles
- [x] 4 escenas generadas en `apps/web/public/tours`

### F4 · Experiencia del visitante ✅
- [x] Portada, recorrido, selector de guía, dock con chat por texto y voz, tarjeta de producto, bandeja de comparación, barra superior, brújula
- [x] Recorrido guiado que se detiene al tomar el control; el guía puede llevar al visitante a otra sala (`go_to_scene`)
- [x] Acento de marca por cliente (`.brand-scope`)
- [x] Barra superior rediseñada (28/11/2026): botón de inicio, selector de sala con nombre y descripción, recorrido guiado integrado con avance, idioma con banderas, ícono de pantalla completa según el estado y tooltips explicativos en todos los controles. Tipografía Fraunces + Manrope + IBM Plex Mono
- [x] Sistema de movimiento «Cristal que emerge» ([`MOTION.md`](MOTION.md)): tokens, `Presence` para entradas y salidas, escalonado, movimiento reducido y una prueba que impide animar fuera del sistema
- [ ] Videos de hotspots (no hay archivos: el diálogo muestra «no disponible»)

### F5 · IA conversacional ✅ (`@umbral/ai`)
- [x] Proveedor compatible con OpenAI (Groq, Workers AI, AI Gateway), cadena de respaldo, proveedor local determinista
- [x] Herramientas del catálogo y de navegación, defensa ante inyección, verificador de cifras
- [x] 13 evaluaciones (`pnpm evals`)

### F6 · API ✅ (`workers/api`)
- [x] Hono: tours publicados, chat SSE, STT, TTS con caché, rate limit, CORS, registro de uso y trazas en Langfuse
- [x] `wrangler.jsonc` con static assets para servir la web desde el mismo Worker

### F7 · Avatares ✅ (`@umbral/avatar`)
- [x] Lip-sync por análisis espectral (visemas aa/ih/ou/ee/oh) con pruebas
- [x] Avatar procedural estilizado (respaldo) y cargador VRM con three-vrm, cargado bajo demanda
- [x] Guías ilustrados y animados (28/11/2026): `tools/portrait-pipeline` recorta, alinea y normaliza las hojas; `@umbral/avatar/portrait` mueve la boca con la voz y da a cada guía un temperamento (gestos, respiración, saludo). El Studio permite cambiar el temperamento
- [x] Animación por recortes (28/11/2026): se eliminó el fundido entre cuadros, que dejaba lentes y cabello «fantasma» porque cada cuadro es un dibujo distinto. Ahora hay un dibujo base fijo; el pipeline alinea cada cuadro con él y recorta solo ojos y boca, que se cambian en 50 ms. Un renderizador WebGL2 deforma una malla (cabeza desde el cuello, mandíbula con la voz, respiración) movida por resortes con rebote según el temperamento; la inclinación es deformación, no un cuadro. Respaldo en Canvas 2D
- [ ] Confirmar la licencia de las ilustraciones (requiere al usuario)

### F8 · Editor (Studio) ✅
- [x] `StudioRepository` con implementación local (IndexedDB) y Supabase
- [x] Recorridos, catálogo, guías, equipo y uso; editor con grafo de escenas (React Flow), hotspots arrastrables, inspector, deshacer/rehacer
- [x] Subida de panoramas con tiles generados en un Web Worker; publicar, volver a una versión y vista previa

### F9 · Operación ✅
- [x] GitHub Actions: checks, Lighthouse CI, Playwright; despliegue condicionado a `DEPLOY_ENABLED`; keep-alive de Supabase; reinicio nocturno de la demo
- [x] Sentry, PostHog y Langfuse detrás de variables de entorno (sin claves no se cargan)

### F10 · Documentación y entregables ✅
- [x] README, caso de estudio en `/case-study`, créditos en `/credits` y ADR 0001–0003
- [x] Exportador de Unity (`unity/`) para renders propios con hotspots calibrados (sin compilar aún en el editor)

### Fase 2
- [x] Recorrido guiado, deshacer/rehacer, navegación por el avatar
- [x] Panel de uso y costo por cliente, Lighthouse CI
- [ ] Mini-mapa, regresión visual
- [ ] Showroom jugable en Unity WebGL

## Pendientes que requieren al usuario (al final)
Ver [`DEPLOY.md`](DEPLOY.md).
- Cuentas gratuitas: Supabase, Cloudflare (R2 puede pedir tarjeta), Groq, Sentry, PostHog, Langfuse, GitHub.
- Licencia de las ilustraciones de los guías, renders del showroom en Unity y videos de hotspots.
- Despliegue y verificación en un visor VR real.
