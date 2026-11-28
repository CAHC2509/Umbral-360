# Sistema de movimiento: «Cristal que emerge»

La interfaz de Umbral está hecha de paneles de cristal sobre un panorama. El movimiento cuenta de dónde sale cada panel y adónde vuelve: nada aparece ni desaparece de golpe, y nada se mueve más de lo necesario. Respeta la decisión de identidad «movimiento sobrio» ([`decisions.md`](decisions/decisions.md)).

## Reglas obligatorias

La prueba `apps/web/src/motion/motion-rules.test.ts` falla si se rompe M1. El resto del documento explica cómo aplicarlas.

- **M1. Un solo sistema.** Toda animación usa las clases `motion-*` y los tokens de [`packages/ui/src/motion.css`](../packages/ui/src/motion.css). Prohibido en componentes: `animate-*` de Tailwind (salvo `animate-spin`), `duration-*`, `delay-*`, `ease-*`, `transition-all` y valores de animación escritos a mano. Las utilidades `transition-colors`, `transition-opacity` o `transition-[prop]` sí se permiten: heredan la duración y la curva del sistema.
- **M2. Nada aparece ni desaparece en seco.** Las superficies flotantes (diálogos, menús, tooltips, paneles del recorrido, tarjetas, avisos superpuestos) entran y salen; las condicionales se envuelven en `<Presence>`. El contenido en el flujo (mensajes de estado, filas, errores de formulario) solo entra: al irse libera su espacio de inmediato para no mover el layout.
- **M3. Se mueve desde su ancla.** Lo anclado abajo sube (`motion-rise`), lo anclado arriba baja (`motion-drop`), lo que sale de un botón crece desde él (`motion-pop` con su `transform-origin`), los diálogos son `motion-sheet` y los fondos `motion-fade`. Las salidas recorren el camino inverso.
- **M4. Sobrio.** Solo se animan opacidad y transformaciones pequeñas (10 px, escala 0,96); sin rebotes ni sobrepasos. Las entradas duran 280 ms (440 ms los diálogos) con `--ease-enter`; las salidas, 160 ms con `--ease-exit`. Las listas se escalonan con `stagger()` (45 ms, hasta 8 elementos).
- **M5. Bucles solo para estados vivos.** Solo indican algo que está pasando: la carga (`animate-spin`), la voz del guía (`motion-equalizer`) y los productos sin ver (`motion-beacon`).
- **M6. Movimiento reducido.** Con `prefers-reduced-motion` todo queda en fundidos de 120 ms, sin desplazamientos, escalas, escalonado ni bucles. Lo resuelven los tokens; ningún componente lo maneja a mano.

## Principios

1. **Origen.** Cada superficie entra desde donde está anclada y sale por el mismo camino.
2. **Continuidad.** Si algo se reemplaza (la tarjeta de otro producto, la burbuja del guía que se abre en panel), el cambio se ve como una transformación del mismo objeto, no como un corte.
3. **Economía.** Solo opacidad y transformaciones pequeñas. Las salidas son más cortas que las entradas: lo que se va no debe hacer esperar.
4. **Vida, no espectáculo.** Los bucles solo señalan algo que está pasando (el guía habla, un producto espera ser visto).

## Tokens

Definidos en [`packages/ui/src/motion.css`](../packages/ui/src/motion.css).

| Token | Valor | Uso |
|---|---|---|
| `--motion-instant` | 100 ms | Respuesta al pulsar |
| `--motion-quick` | 160 ms | Salidas, menús, tooltips, cambios de color |
| `--motion-base` | 280 ms | Entrada de paneles, tarjetas y burbujas |
| `--motion-slow` | 440 ms | Diálogos y puntos del panorama |
| `--motion-stagger` | 45 ms | Retraso entre elementos de una lista (máximo 8) |
| `--motion-distance` | 10 px | Desplazamiento de entrada |
| `--motion-scale` | 0,96 | Escala inicial de lo que crece desde un botón |
| `--ease-enter` | `cubic-bezier(0.16, 1, 0.3, 1)` | Entradas: rápido al inicio, se posa suave |
| `--ease-exit` | `cubic-bezier(0.4, 0, 1, 1)` | Salidas: arranca suave y se va |
| `--ease-move` | `cubic-bezier(0.65, 0, 0.35, 1)` | Cambios de estado y transiciones de Tailwind |

`transition-colors`, `transition-opacity` y similares heredan `--motion-quick` y `--ease-move`, porque el sistema redefine las duraciones por defecto de Tailwind.

## Qué clase usar

| Elemento | Clase | Ejemplos |
|---|---|---|
| Panel anclado abajo | `motion-rise` | Tarjeta de producto, bandeja de comparación, mensajes del chat, pestañas del Studio |
| Panel anclado arriba | `motion-drop` | Barra superior, recorrido guiado y brújula, pista del editor |
| Sale de un botón | `motion-pop` + origen | Menú de escenas, tooltips, dock del guía, sugerencias |
| Diálogo modal | `motion-sheet` | `Dialog` de `packages/ui`, selector de guía |
| Fondo o capa | `motion-fade` | Velos de diálogos, pista «Arrastra para mirar», vista previa |
| Texto que cambia en su lugar | `motion-swap` + `key` | Nombre de la escena |
| Punto del panorama | `motion-marker` | Hotspots al llegar a una escena (escalonados) |
| Botón o control | `motion-press` | `Button`, `IconButton`, chips |
| Tarjeta enlazada | `motion-lift` (+ `motion-zoom` en su imagen) | Recorridos de la portada, selector de guía |
| Sección larga de página | `motion-reveal` | Portada: aparece al hacer scroll (si el navegador lo soporta) |
| Estado vivo en bucle | `motion-equalizer`, `motion-beacon` | Voz del guía, productos sin seleccionar |

El origen de `motion-pop` se define con `motionOrigin('100% 100%')` o, en componentes de Radix, con su variable (`origin-(--radix-dropdown-menu-content-transform-origin)`).

## Entrar y salir

Las clases leen `data-state`. Sin atributo o con `open` animan la entrada; con `closed`, la salida. Los componentes de Radix (Dialog, DropdownMenu, Tooltip) ya ponen ese atributo y esperan a que termine la salida.

Para lo que se monta de forma condicional, se usa `Presence`:

```tsx
<Presence present={selected.length > 0}>
  <Glass className="motion-rise">…</Glass>
</Presence>
```

`Presence` mantiene el último contenido en estado `closed` hasta que termina su animación (o 400 ms como máximo) y luego lo desmonta. Si el hijo es un componente propio, debe pasar `data-state` y `onAnimationEnd` (tipo `MotionProps`) a su elemento raíz.

Para que un reemplazo se vea como un objeto nuevo, se cambia su `key` dentro de `Presence` (la tarjeta de producto usa el id del hotspot).

`Dialog` de `packages/ui` avisa al padre que se cerró solo cuando terminó su salida, así que los diálogos montados de forma condicional también animan al cerrarse.

## Escalonado

```tsx
{items.map((item, index) => (
  <li key={item.id} className="motion-rise" style={stagger(index)}>…</li>
))}
```

Los puntos del panorama reciben el índice en el botón para que el punto y su etiqueta compartan el retraso.

## Movimiento reducido

Con `prefers-reduced-motion: reduce` los tokens cambian solos: distancia 0, escala 1, sin escalonado, duraciones de 120 ms y sin bucles. Los componentes no necesitan hacer nada.

## Qué no hacer

- Animar `width`, `height`, `top` o `left`: mueven el layout y van a saltos.
- Usar rebotes, resortes con sobrepaso o animaciones de más de 440 ms.
- Animar la salida de contenido en el flujo: el hueco que deja mueve todo lo demás.
- Escribir `duration-300`, `ease-out`, `animate-pulse` o `style={{ animationDelay }}` en un componente. La prueba `motion-rules.test.ts` lo detecta.
