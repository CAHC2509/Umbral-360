# ADR 0001 · Motor 360 propio sobre three.js

**Estado:** aceptada · 2026-11-27

## Contexto

El visor debe mostrar panoramas de alta resolución con nitidez y fluidez en computador, celular y gafas VR, y la experiencia depende de que la cámara, los controles y la navegación se sientan como en un videojuego.

## Decisión

Construir `@umbral/viewer-core`, un motor sin dependencias de React sobre three.js, con tiles multiresolución en cubemap, LOD por densidad de pantalla, caché LRU, hotspots DOM posicionados por el motor y WebXR.

## Alternativas descartadas

- **Photo Sphere Viewer:** excelente y mantenida, pero el resultado sería configuración de una librería.
- **React Three Fiber:** ata el bucle de render al ciclo de React y los tiles habría que programarlos igual.
- **Babylon.js:** WebXR completo, pero más peso y menos ecosistema de skills.

## Consecuencias

Más trabajo inicial, a cambio de control total del render bajo demanda, la memoria de GPU y las transiciones. La convención de caras se comparte con el pipeline y el Web Worker del editor.
