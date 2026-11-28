# Decisiones del proyecto 360°

Exportado: 27/11/2026, 20:53:31. Fuente de verdad de las decisiones de stack, diseño y alcance.

**Requisito indispensable del usuario: todo el proyecto debe costar US$0.** Ningún servicio de pago, ni siquiera con tope de gasto, sin aprobación explícita.

Alcance: MVP de 52,5 días (unas 10.5 semanas) y fase 2 de 8,5 días (unas 1.7 semanas). Costo mensual: US$0.

## Cobertura de la oferta

- Full-stack a producción: 100%
- 360°, WebGL y VR: 100%
- IA conversacional y voz: 100%
- Multi-cliente y permisos: 100%
- Operación y costos: 100%
- Videojuegos: 100%
- Programar con IA: 100%

## 000° Concepto de la demo

- **Tema del recorrido principal:** Showroom de muebles y diseño
- **Clientes de ejemplo en la plataforma:** Dos clientes con identidad propia
- **Idiomas de la interfaz y del avatar:** Español e inglés
- **Ritmo de trabajo:** Tiempo completo

## 036° Contenido y assets

- **Origen de los panoramas:** Mixto: renders propios en Unity + Poly Haven
- **Modelos 3D de productos:** Poly Haven Models (CC0)
- **Datos del catálogo:** Catálogo ficticio escrito a mano
- **Sonido:** Kenney Interface Sounds (CC0) + ambiente sutil

## 072° Visor 360

- **Motor del visor:** Motor propio sobre Three.js
- **Estrategia de resolución:** Tiles multiresolución en cubemap
- **Gafas de realidad virtual:** WebXR inmersivo
- **Transición entre escenas:** Avance hacia el punto
- **Interacciones extra del visitante:** Hotspots de video y galería; Mini-mapa con orientación [fase 2]; Recorrido guiado automático [fase 2]

## 108° Editor visual

- **Funciones del editor:** Carga de panoramas con tiles generados en el navegador; Grafo de escenas con React Flow; Colocar hotspots sobre el panorama; Deshacer, rehacer y guardado automático [fase 2]; Borrador, publicación y versiones; Configuración de avatares; Editor del catálogo aprobado; Invitaciones y roles
- **Librería de componentes:** shadcn/ui + Radix + Tailwind v4

## 144° Plataforma y datos

- **Framework del front:** React + Vite + TanStack Router
- **Backend, datos y autenticación:** Supabase + Cloudflare
- **Hosting del front:** Cloudflare Workers (static assets)
- **Acceso para quien revise la postulación:** Botón «Entrar como editor de demo»

## 180° IA conversacional

- **Modelo de lenguaje:** Cadena gratuita: Groq → Workers AI
- **Cómo se limita al catálogo aprobado:** Herramientas sobre el catálogo + búsqueda semántica
- **Capacidades del avatar:** Contexto de escena; Selección de productos en el panorama; El avatar te lleva a otra escena [fase 2]; Evaluaciones automáticas; Defensa ante prompt injection y temas ajenos

## 216° Voz

- **Reconocimiento de voz:** Web Speech API + respaldo Whisper
- **Síntesis de voz:** Aura-2 en español (Workers AI) + caché + voz del navegador
- **Sincronización de labios:** Visemas por análisis del audio

## 252° Avatares

- **Origen y estilo del avatar:** VRM estilizado creado en VRoid Studio `[CAMBIADO 28/11/2026: ilustraciones 2D de 8 cuadros aportadas por el autor, animadas con un animador propio; el VRM queda como respaldo opcional. Ver tools/portrait-pipeline] `[CAMBIADO 28/11/2026: animación por recortes en WebGL2 (dibujo base + rasgos intercambiables + malla deformable con resortes) en lugar de fundidos entre cuadros, que se veían antinaturales]``
- **Animación del cuerpo:** Mixamo
- **Avatares para elegir:** Tres
- **Dónde aparece el avatar:** Ventana flotante en una esquina

## 288° Identidad visual

- **Dirección visual:** Cristal nocturno
- **Tipografía:** Geist + Geist Mono `[CAMBIADO 28/11/2026 a pedido del usuario, por resultar genérica: Fraunces para títulos, Manrope para la interfaz e IBM Plex Mono para datos, todas OFL y servidas desde el propio dominio]`
- **Color de acento:** Cobalto
- **Iconografía:** Lucide (ISC)
- **Movimiento de la interfaz:** Sobrio `[APLICADO 27/11/2026: sistema «Cristal que emerge», ver ../MOTION.md]`
- **Nombre del producto:** Umbral

## 324° Operación y postulación

- **Monitoreo:** Sentry; PostHog; Langfuse; Cloudflare AI Gateway; Panel propio de costo y latencia por cliente [fase 2]
- **Pruebas:** Vitest; Playwright E2E; Regresión visual con capturas [fase 2]; Prueba de aislamiento entre clientes; Lighthouse CI con presupuestos [fase 2]
- **Integración y despliegue:** GitHub Actions con vista previa por pull request
- **Qué envías con la hoja de vida:** Página de caso de estudio; Video de dos minutos; README con diagrama de arquitectura; Documento de flujo de trabajo con IA; Segundo proyecto: el showroom jugable en Unity WebGL [fase 2]; Registro de decisiones de arquitectura

## Alertas abiertas

- [WARN] Supabase pausa tras 7 días sin actividad. Programa un ping cada 3 días con GitHub Actions y una alerta si falla: un reclutador no debe encontrar la demo caída.
- [WARN] El MVP tarda unas 11 semanas. Para postular antes, simplificar lo más costoso: motor propio sobre Three.js, renders propios en Unity y tiles multiresolución.
- [INFO] El LLM de respaldo, Whisper y Aura comparten las 10.000 neuronas diarias de Workers AI: rate limit por visitante.
- [APLICADO 27/11/2026: alternativa sin tarjeta] Cloudflare R2 suele exigir registrar una tarjeta para activarse, aunque no cobre dentro del plan gratis. Si no se quiere registrar tarjeta: recorridos publicados servidos como static assets del Worker y subidas del editor a Supabase Storage (1 GB).
