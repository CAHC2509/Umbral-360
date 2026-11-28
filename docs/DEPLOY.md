# Puesta en línea de Umbral

Pasos para publicar la demo en `https://umbral.<tu-subdominio>.workers.dev` con costo US$0. Todo es opcional salvo GitHub y Cloudflare: sin las demás cuentas la demo funciona igual, con el contenido de demo y el guía local determinista.

Orden recomendado: 1 → 2 → 3 publica una demo ya funcional; 4 a 6 la mejoran.

| # | Servicio | Para qué | ¿Pide tarjeta? |
|---|---|---|---|
| 1 | GitHub | Repositorio público, CI y despliegue | No |
| 2 | Cloudflare Workers | Web y API en el mismo Worker, Workers AI (voz y LLM de respaldo), AI Gateway | No |
| 3 | Groq | LLM principal (gpt-oss-120b) y Whisper | No |
| 4 | Supabase (opcional) | Studio con cuentas reales, publicación, RLS, uso por cliente. La demo pública no lo necesita: ver «Seguridad» | No |
| 5 | Sentry, PostHog, Langfuse | Errores, analítica de producto, trazas de IA | No |
| — | Cloudflare R2 | **No se usa.** Los tiles de la demo se sirven como static assets del Worker (517 archivos, 11 MB) y las subidas del Studio van a Supabase Storage (1 GB) | Suele pedirla: no activar |
| — | Workers KV | Caché de la voz del guía (binding `TTS_AUDIO`). Se crea sola en el primer despliegue; no hay que configurarla | No |

> **Voz y cuota.** Aura-2 consume la cuota gratuita de Workers AI (10.000 neuronas al día, unos 3.500 caracteres de voz). Cada frase generada se guarda 90 días en KV, así que los saludos, el recorrido guiado y las preguntas frecuentes solo gastan cuota la primera vez. Si la cuota se agota, la web pasa sola a la voz del navegador hasta el día siguiente (se reinicia a las 00:00 UTC).

> Nunca subas `.dev.vars`, `.env` ni claves al repositorio. Las claves de servidor van como secretos del Worker; solo las públicas (`VITE_*`) van al navegador.

## 1. GitHub

1. Crea un repositorio **público** (Actions es ilimitado en repos públicos).
2. Sube el código: `git remote add origin <url-del-repositorio>` y `git push -u origin main`.
3. El workflow **CI** corre solo: formato, lint, tipos, pruebas, evaluaciones, Lighthouse y Playwright. Los demás workflows esperan a que actives `DEPLOY_ENABLED`.
4. Protege el repositorio (Settings):
   - **Actions → General → Fork pull request workflows:** «Require approval for all external contributors». Así nadie ejecuta código en tu CI sin que lo apruebes.
   - **Actions → General → Workflow permissions:** «Read repository contents» (los workflows ya piden solo lectura).
   - **Code security:** activa *Dependabot alerts*, *Secret scanning* y *Push protection* (gratis en repos públicos). Push protection bloquea un push si contiene una clave.
   - **Branches → Add rule** para `main`: exige pull request y que pase **CI** antes de fusionar, y bloquea los *force push*.
5. Activa la verificación en dos pasos en GitHub, Cloudflare, Groq y Supabase.

## 2. Cloudflare

1. Crea una cuenta gratuita en <https://dash.cloudflare.com/sign-up> y elige tu subdominio `*.workers.dev` (Workers & Pages → Overview).
2. Copia tu **Account ID** (barra lateral de Workers & Pages).
3. Crea un **API token** (My Profile → API Tokens → Create Token → plantilla *Edit Cloudflare Workers*), limitado a tu cuenta en *Account Resources* y sin acceso a zonas. Será `CLOUDFLARE_API_TOKEN`.
4. **AI Gateway** (AI → AI Gateway → Create Gateway, por ejemplo `umbral`). El nombre es `CF_AI_GATEWAY_ID`. Activa caché y rate limiting en el gateway.
5. **Token de Workers AI** (AI → Workers AI → Use REST API → Create a Workers AI API Token). Será `WORKERS_AI_TOKEN`. La voz (Aura-2 y Whisper) usa el binding `AI` y no necesita token.
6. Prueba el despliegue desde tu PC:
   ```bash
   pnpm --filter @umbral/web build
   pnpm --filter @umbral/api exec wrangler login
   pnpm --filter @umbral/api exec wrangler deploy
   ```
7. No hace falta configurar orígenes: en producción la API solo acepta peticiones de su propio dominio. `ALLOWED_ORIGINS` existe únicamente para desarrollo local (ver `.dev.vars.example`).

Límite a vigilar: 10.000 neuronas diarias de Workers AI, compartidas por voz y LLM. La API ya aplica rate limit por IP y por cliente; el del AI Gateway es la segunda barrera, porque el de la API vive en la memoria de cada instancia del Worker. Ningún servicio tiene tarjeta registrada, así que un abuso solo agota la cuota del día y el guía pasa al modo local: nunca genera cobros.

## 3. Groq

1. Crea una cuenta en <https://console.groq.com> y una API key.
2. Guárdala como secreto del Worker:
   ```bash
   cd workers/api
   pnpm exec wrangler secret put GROQ_API_KEY
   pnpm exec wrangler secret put CF_ACCOUNT_ID
   pnpm exec wrangler secret put CF_AI_GATEWAY_ID
   pnpm exec wrangler secret put WORKERS_AI_TOKEN
   ```
3. Comprueba `https://umbral.<tu-subdominio>.workers.dev/api/health`: `llm` debe ser `groq` y `speech` debe incluir `groq-whisper` y `workers-ai-aura`. Si Groq falla, la API pasa sola a Workers AI y luego al guía local.
4. En local, copia [`workers/api/.dev.vars.example`](../workers/api/.dev.vars.example) a `.dev.vars` o exporta `GROQ_API_KEY` antes de `pnpm dev` y `pnpm evals`.

## 4. Supabase

1. Crea un proyecto gratuito en <https://supabase.com/dashboard> (región cercana a tus visitantes).
2. En **SQL Editor**, ejecuta en este orden el contenido de:
   1. [`supabase/migrations/20261127000000_core.sql`](../supabase/migrations/20261127000000_core.sql)
   2. [`supabase/migrations/20261128000000_studio.sql`](../supabase/migrations/20261128000000_studio.sql)
   3. [`supabase/seed.sql`](../supabase/seed.sql) (los dos clientes de demo, publicados)
3. **Cuenta de demo compartida** (Authentication → Users → Add user → Create new user, con «Auto confirm»). Usa un correo creado solo para esto, no el tuyo personal. Copia su **User UID** y dale roles:
   ```sql
   insert into public.memberships (tenant_id, user_id, role, email) values
     ('tenant-casa-lumen', '<USER_UID>', 'owner', '<correo-demo>'),
     ('tenant-museo-arcilla', '<USER_UID>', 'editor', '<correo-demo>');
   ```
   El reinicio nocturno (`reset-demo.yml`) borra lo que los visitantes cambien y restaura estos roles.
4. En Project Settings → API copia la **URL**, la **anon key** y la **service_role key**. En Project Settings → Database copia la **connection string** (modo *Session pooler*), que será `SUPABASE_DB_URL`.
5. Secretos del Worker:
   ```bash
   pnpm exec wrangler secret put SUPABASE_URL
   pnpm exec wrangler secret put SUPABASE_ANON_KEY
   pnpm exec wrangler secret put SUPABASE_SERVICE_ROLE_KEY
   ```
6. Authentication → URL Configuration: pon `https://umbral.<tu-subdominio>.workers.dev` como *Site URL* y añade `/studio` a las redirecciones. El correo integrado de Supabase permite pocos enlaces mágicos por hora: es suficiente para la demo, que entra con la cuenta compartida.
7. Opcional: `pnpm dlx supabase gen types typescript --project-id <id> > apps/web/src/features/studio/data/database.types.ts` para tipar supabase-js y quitar el `eslint-disable` de `repository-context.ts`.

Límites: el proyecto se pausa tras 7 días sin actividad (`keep-alive.yml` lo consulta cada 3 días) y no hay backups (el seed es la fuente de verdad).

## 5. Observabilidad (opcional)

| Servicio | Dónde | Variable |
|---|---|---|
| Sentry | <https://sentry.io> → proyecto *React* → DSN | `VITE_SENTRY_DSN` |
| PostHog | <https://posthog.com> → Project API key | `VITE_POSTHOG_KEY` |
| Langfuse | <https://cloud.langfuse.com> → API keys | secretos `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` y `LANGFUSE_HOST` |

Sin estas variables el código de observabilidad no se descarga.

## 6. Variables del repositorio y despliegue automático

GitHub → Settings → Secrets and variables → Actions.

**Secrets**

| Nombre | Valor |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Token del paso 2.3 |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID |
| `SUPABASE_DB_URL` | Connection string del paso 4.4 |

**Variables**

| Nombre | Valor |
|---|---|
| `DEPLOY_ENABLED` | `true` (activa deploy, keep-alive y reset-demo) |
| `PUBLIC_URL` | `https://umbral.<tu-subdominio>.workers.dev` |
| `VITE_DATA_MODE` | `local` para la demo pública (recomendado, ver «Seguridad»); `supabase` solo si el Studio es para cuentas reales |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Paso 4.4 (la anon key es pública por diseño; la protege RLS) |
| `VITE_DEMO_EMAIL`, `VITE_DEMO_PASSWORD` | **No las definas en la demo pública.** Quedan visibles en el navegador y darían a cualquiera permiso para publicar (ver «Seguridad») |
| `DEMO_USER_ID` | User UID del paso 4.3 |
| `VITE_SENTRY_DSN`, `VITE_POSTHOG_KEY` | Paso 5, si los usas |

Con eso, cada push a `main` despliega producción y cada pull request sube una versión de vista previa con alias `pr-<número>`.

## Seguridad

Lo que ya resuelve el código:

- **Cabeceras de seguridad** en todo el sitio ([`apps/web/public/_headers`](../apps/web/public/_headers)) y la API: política de contenido estricta (solo scripts propios), prohibido incrustar el sitio en otras páginas, `nosniff` y permisos del navegador limitados a micrófono y realidad virtual.
- **Contenido validado** con Zod en el servidor y en el navegador. Los enlaces de los hotspots solo aceptan `http(s)`: una URL `javascript:` se rechaza al guardar y nunca se abre.
- **Aislamiento entre clientes** con Row Level Security y pruebas que lo verifican. El navegador solo recibe la clave pública (`anon`); la `service_role` vive como secreto del Worker.
- **Límites de abuso:** tamaño de preguntas, audio y texto a voz; voces permitidas por lista; rate limit por IP y por cliente.
- **CI sin secretos para forks:** los pull requests de terceros nunca llegan al paso de despliegue, las acciones están fijadas a commits exactos y los tokens del workflow son de solo lectura.

Lo que depende de cómo despliegues:

- **Demo pública en modo `local`.** Cada visitante edita el Studio en su propio navegador y nada se comparte. Si usas Supabase con una cuenta compartida (`VITE_DEMO_PASSWORD`), cualquiera podría publicar textos o imágenes visibles para todos hasta el reinicio nocturno.
- **Nunca** pongas en variables `VITE_*` algo que no deba ser público: todo lo `VITE_*` termina en el JavaScript que descarga el visitante.
- Si una clave se filtra, revócala en el servicio y vuelve a crearla con `wrangler secret put`.

## 7. Verificación final

- [ ] `/api/health` responde con `data: "supabase"`, `llm: "groq"` y la voz esperada.
- [ ] Recorrido de Casa Lumen: comparar dos productos, preguntar por la entrega (dato faltante) y pedir «llévame a la zona lounge».
- [ ] Voz: preguntar por micrófono y escuchar la respuesta.
- [ ] Studio: entrar con la cuenta de demo, mover un hotspot, publicar y ver la versión nueva en el recorrido.
- [ ] Lighthouse en el workflow CI (reporte en los artefactos).
- [ ] Gafas VR: abrir el recorrido en el navegador del visor y pulsar «Ver en realidad virtual».

## Contenido que depende de ti

| Qué | Cómo | Dónde va |
|---|---|---|
| Renders propios del showroom | Exportador de [`unity/`](../unity/README.md) con modelos CC0 de Poly Haven; calibrar una vez | Pipeline de tiles → `apps/web/public/tours/...`; registrar los modelos en `ASSETS_CREDITS.md` |
| Videos de hotspots | MP4 H.264, menos de 10 MB, con licencia libre | `apps/web/public/media/` |
