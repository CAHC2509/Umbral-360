# Exportador de Unity para Umbral

Herramientas para renderizar escenas propias en Unity (showroom con modelos CC0 de Poly Haven) y llevarlas a Umbral con los hotspots de producto en la posición exacta.

## Instalación

1. Copia `Runtime/` y `Editor/` dentro de `Assets/_ProjectName/Umbral/` de tu proyecto Unity (la carpeta `Editor/` debe conservar ese nombre).
2. Unity 6 con URP o HDRP. Para mejor resultado, usa iluminación horneada o HDRP con Path Tracing en la cámara de captura.

## Flujo

1. Añade un `UmbralCapturePoint` en el punto desde el que el visitante verá la sala (altura de ojos, unos 1,6 m). Ponle el mismo `sceneId` que tendrá en el recorrido.
2. Añade `UmbralProduct` a cada mueble con su `productId` del catálogo (por ejemplo `cl-sofa-lino`).
3. Selecciona el punto de captura y usa **Umbral → Export Selected Capture Point**. Se generan en `UmbralExport/<sceneId>/`:
   - `<sceneId>.jpg`: equirectangular de 8192 × 4096.
   - `<sceneId>.hotspots.json`: `yaw` y `pitch` de cada producto con la misma convención del visor.
4. Genera los tiles:
   ```bash
   pnpm --filter @umbral/pano-pipeline start ../UmbralExport/main-room/main-room.jpg --out apps/web/public/tours/casa-lumen/main-room
   ```
5. Copia los `yaw`/`pitch` del JSON a los hotspots de producto (o súbelos desde el Studio).

## Calibración (hazla una vez)

**Umbral → Create Calibration Markers** crea cubos de colores alrededor del punto de captura. Exporta y abre la escena en el visor:

| Cubo | Debe aparecer en |
|---|---|
| Rojo (+Z) | yaw 0, al frente |
| Verde (+X) | yaw 90, a la derecha |
| Amarillo (−Z) | yaw 180, detrás |
| Azul (−X) | yaw −90, a la izquierda |
| Blanco (+Y) | pitch 90, arriba |

Si el verde aparece a la izquierda, la imagen de `ConvertToEquirect` viene espejada en tu versión de Unity: voltea la imagen horizontalmente antes del pipeline y cambia el signo de `yaw` en `BuildHotspots`.
