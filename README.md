# Umbral

Plataforma para **crear, editar y publicar recorridos virtuales 360°** con un **guía conversacional** que el visitante elige y que responde por voz o texto usando solo la información aprobada por cada cliente.

**Demo en vivo:** <https://umbral.umbral-api.workers.dev>

Proyecto de portafolio construido de punta a punta por una sola persona: motor 360 propio, editor sin código, backend multi-cliente, IA conversacional con voz y avatares 3D, pruebas y CI. Todo funciona con servicios gratuitos.

> **Pruébalo en local en un minuto:** `pnpm install && pnpm dev` y abre <http://localhost:5173>. No necesita cuentas ni claves: usa el contenido de demo y un proveedor de IA local determinista.

## Qué se puede hacer

| Para el visitante | Para el equipo de diseño (Studio) |
|---|---|
| Recorrer panoramas 8K con carga progresiva por tiles, en computador, celular o gafas VR (WebXR) | Subir panoramas: el navegador genera los tiles en un Web Worker |
| Elegir entre tres guías con personalidad, voz y apariencia propias | Conectar escenas arrastrando en un mapa (React Flow) |
| Tocar dos productos y preguntar «¿Cuál es la diferencia entre estos dos?» | Colocar y arrastrar hotspots directamente sobre el panorama |
| Hablar o escribir; el guía responde en streaming, mueve los labios y admite cuándo un dato no está aprobado | Editar el catálogo aprobado y los guías con vista previa 3D en vivo |
| Pedirle al guía «llévame a la zona lounge» y que cambie de sala | Deshacer y rehacer cada cambio del editor (Ctrl+Z / Ctrl+Shift+Z) |
| Activar un recorrido guiado que se detiene en cuanto el visitante toma el control; brújula siempre visible | Publicar versiones inmutables, volver a una anterior y ver una vista previa del borrador |
| Cambiar de idioma (español e inglés) en cualquier momento | Invitar personas con roles (propietario, editor, lector) por cliente |
| | Ver el uso de los guías: preguntas por día, tiempos de respuesta p50, preguntas sin dato aprobado y costo de IA por proveedor |

Dos clientes de demo comparten la plataforma sin mezclar datos: **Casa Lumen** (showroom de muebles) y **Museo Arcilla** (galería de escultura y oficios).

## Arquitectura

```mermaid
flowchart LR
  subgraph Browser
    Web["apps/web<br/>React 19 + Vite + TanStack Router"]
    Viewer["packages/viewer-core<br/>motor 360 sobre three.js"]
    Avatar["packages/avatar<br/>retratos 2D animados + lip-sync"]
    Worker["Web Worker<br/>proyección y tiles"]
  end
  subgraph Cloudflare
    API["workers/api<br/>Hono en Workers"]
    Gateway["AI Gateway"]
    WAI["Workers AI<br/>LLM, Whisper, Aura-2"]
    Assets["Static assets<br/>web, panoramas y tiles"]
  end
  subgraph Supabase
    PG["Postgres + RLS + pgvector"]
    Auth["Auth"]
    Storage["Storage<br/>panoramas del Studio"]
  end
  Groq["Groq<br/>gpt-oss-120b, Whisper"]
  Web --> Viewer
  Web --> Avatar
  Web --> Worker
  Web -->|SSE chat, voz| API
  Web -->|Studio, RLS| PG
  API --> Gateway --> Groq
  Gateway --> WAI
  API -->|documento publicado| PG
  Viewer -->|tiles| Assets
  Web -->|tiles subidos| Storage
```

| Paquete | Responsabilidad |
|---|---|
| [`packages/viewer-core`](packages/viewer-core) | Motor 360 sin React: cámara con inercia, input unificado, tiles multiresolución en cubemap con LOD y caché LRU, hotspots, transiciones y WebXR |
| [`packages/avatar`](packages/avatar) | Guías ilustrados animados por recortes en WebGL2: un dibujo base fijo, boca y ojos intercambiables, una malla que deforma cabeza, mandíbula y pecho con resortes, bocas guiadas por el espectro del audio y un temperamento por guía. Respaldo en Canvas 2D. Respaldo VRM o procedural cargado bajo demanda |
| [`packages/ai`](packages/ai) | Proveedores compatibles con OpenAI, cadena de respaldo, herramientas sobre el catálogo, defensa ante prompt injection, verificador de cifras y evaluaciones |
| [`packages/schema`](packages/schema) | Contratos Zod compartidos: recorrido, escena, hotspot, producto, guía, documento publicado y eventos del chat |
| [`packages/demo-content`](packages/demo-content) | Los dos clientes de demo, con huecos de información deliberados |
| [`packages/ui`](packages/ui) | Tokens de diseño y componentes base sobre Radix |
| [`workers/api`](workers/api) | API en Cloudflare Workers: documento publicado, chat SSE, STT, TTS con caché, rate limit y registro de uso |
| [`supabase`](supabase) | Migraciones con RLS, publicación versionada, invitaciones, seed y pruebas de aislamiento con PGlite |
| [`tools/pano-pipeline`](tools/pano-pipeline) | CLI que convierte un equirectangular 8K en tiles de cubemap en unos 5 segundos |
| [`tools/portrait-pipeline`](tools/portrait-pipeline) | CLI que recorta hojas de expresiones de los guías: quita el fondo, alinea cada cuadro por el torso, iguala el encuadre entre guías y genera una hoja de control |

## Decisiones técnicas que vale la pena mirar

- **Un motor, no un componente.** El visor es una librería imperativa con su propio bucle, render bajo demanda y `dispose()` de cada recurso de GPU. React solo lo monta y escucha eventos; los hotspots son elementos DOM que el motor posiciona en cada frame sin re-render de React.
- **Una sola convención de cubemap.** El pipeline de tiles, el Web Worker del editor y el visor usan las mismas funciones de `viewer-core/geometry`, con pruebas que verifican que cada cara muestrea la dirección correcta y que las aristas empalman.
- **El guía no puede inventar.** El modelo solo ve datos a través de herramientas (`compare_products`, `get_products`, `search_catalog`) y debe llamar a `flag_missing_information` antes de admitir que algo falta. Un verificador marca cualquier cifra de la respuesta que no aparezca en los resultados de las herramientas.
- **La IA es reemplazable y gratis.** Groq → Workers AI → proveedor local, detrás de AI Gateway. El proveedor local es determinista y ejecuta las mismas herramientas, así que la demo, las pruebas y las evaluaciones corren sin claves.
- **Multi-cliente en la base de datos, no solo en la UI.** Cada tabla tiene RLS; publicar construye en SQL un documento inmutable que se valida contra el mismo esquema Zod que usa el navegador.
- **Lip-sync que funciona con cualquier voz.** Los visemas salen del análisis espectral del audio, no de timestamps del proveedor de TTS.

## Calidad

| Verificación | Comando | Estado |
|---|---|---|
| Formato, lint estricto con tipos y TypeScript estricto | `pnpm check` | Sin errores |
| Pruebas unitarias y de integración (Vitest) | `pnpm test` | 199 pruebas |
| Aislamiento entre clientes contra Postgres real (PGlite) | incluidas en `pnpm test` | 18 pruebas |
| Evaluaciones del guía (respuestas esperadas, datos faltantes, inyección, idioma) | `pnpm evals` | 19 de 19 |
| De punta a punta en escritorio y móvil (Playwright) | `pnpm test:e2e` | 13 pruebas |

## Cómo correrlo

Requisitos: Node 24 y pnpm 12.

```bash
pnpm install
pnpm dev            # web + API en http://localhost:5173
pnpm check          # formato, lint, tipos y pruebas
pnpm evals          # evaluaciones del guía (usa GROQ_API_KEY si existe)
pnpm test:e2e       # Playwright
```

Generar tiles para un panorama propio:

```bash
pnpm --filter @umbral/pano-pipeline start ruta/al/equirectangular.jpg --out apps/web/public/tours/cliente/escena
```

Guías: las hojas fuente van en `assets-src/guides/` (fuera de Git) y el reparto de cuadros, junto con las cajas de ojos y boca y el punto del cuello de cada guía, en [`tools/portrait-pipeline/guides.json`](tools/portrait-pipeline/guides.json). El pipeline alinea cada cuadro con el dibujo base (desplazamiento, escala y giro) y recorta solo los rasgos; `--qa` genera una hoja de control con cada variante compuesta.

```bash
pnpm --filter @umbral/portrait-pipeline start --qa control.png
```

Para publicarlo, sigue [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Costos

Todo el stack corre en planes gratuitos y ninguno pide tarjeta: Cloudflare Workers (con static assets para la web y los tiles), Workers AI y AI Gateway; Supabase Free (Postgres, Auth y Storage para lo que sube el Studio); Groq; Sentry, PostHog y Langfuse en sus planes gratuitos. Las rutas de IA y voz tienen rate limit por visitante y por cliente, y la síntesis de voz se guarda en caché.

## Cómo se construyó

Las decisiones de arquitectura están en [`docs/adr`](docs/adr) y el registro de avance en [`docs/PROGRESS.md`](docs/PROGRESS.md).

## Créditos

Panoramas y modelos CC0 de [Poly Haven](https://polyhaven.com). Marcas, catálogos y personas de la demo son ficticios. Detalle en [`ASSETS_CREDITS.md`](ASSETS_CREDITS.md).
