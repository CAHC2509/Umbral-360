# ADR 0002 · Guía con herramientas sobre el catálogo y cadena de proveedores gratuita

**Estado:** aceptada · 2026-11-27

## Contexto

El guía debe responder con la información aprobada del cliente, reconocer cuándo falta y costar US$0.

## Decisión

- El modelo accede a los datos solo mediante herramientas (`get_products`, `compare_products`, `search_catalog`) y debe llamar a `flag_missing_information` antes de admitir un faltante.
- Una capa `LlmProvider` compatible con OpenAI encadena Groq (gpt-oss-120b) → Workers AI (gpt-oss-20b) → proveedor local determinista, detrás de AI Gateway.
- Un verificador compara las cifras de la respuesta con los resultados de las herramientas.
- Las evaluaciones corren con el proveedor local en CI y con proveedores reales cuando hay clave.

## Alternativas descartadas

- **Catálogo completo en el prompt:** no escala y aumenta las alucinaciones.
- **Solo RAG:** comparar dos productos exactos es más fiable por id que por similitud.
- **Gemini gratuito:** entrena con los datos y no puede servir a usuarios del EEE.
- **Modelos comerciales de pago:** mejor calidad, pero no son gratis; quedan como proveedores intercambiables.

## Consecuencias

El sistema sigue funcionando si un proveedor agota su cupo, y la demo funciona sin ninguna clave.
