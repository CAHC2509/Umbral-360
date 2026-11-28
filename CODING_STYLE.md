# Estilo de Escritura de Código (TypeScript)

Patrones y convenciones sintácticas del proyecto. Todo el código nuevo replica este estilo. Lo que puede comprobar una herramienta (Prettier, ESLint, `tsc`) lo comprueba la herramienta, no la revisión.

---

## 1. Orden dentro de un módulo

1. Imports: externos, luego paquetes del monorepo (`@umbral/schema`, `@umbral/viewer-core`), luego relativos. Sin imports con efectos secundarios salvo estilos.
2. Tipos y esquemas locales.
3. Constantes del módulo.
4. Exportación principal (componente, clase o función).
5. Funciones privadas auxiliares, en el orden en que se usan.

## 2. Orden dentro de una clase (`viewer-core`)

1. Campos `readonly` inyectados por el constructor.
2. Campos privados de estado y objetos reutilizables del bucle de render (`private readonly tempVector = new Vector3()`).
3. `constructor`.
4. Ciclo de vida: `init()`, `update(deltaSeconds)`, `dispose()`.
5. API pública.
6. Métodos privados.

## 3. Orden dentro de un componente React

1. Hooks de datos y stores.
2. Estado local y referencias.
3. Valores derivados.
4. Efectos (cada uno con su cleanup simétrico).
5. Manejadores (`handleSceneSelect`).
6. `return` del JSX.

## 4. Sintaxis y formato

- 2 espacios, comillas simples, punto y coma, coma final en multilínea (Prettier).
- `const` por defecto; `let` solo si se reasigna; nunca `var`.
- Funciones de una sola expresión con flecha y cuerpo de expresión.
- Funciones exportadas con tipo de retorno explícito; en locales se permite la inferencia.
- `import type` para importaciones solo de tipos.
- Exportaciones con nombre; sin `export default` salvo donde la herramienta lo exige (rutas, configuración de Vite).
- Nada de números mágicos: constantes con unidad en el nombre (`FADE_DURATION_MS`, `MAX_TILE_LEVEL`, `FOV_DEGREES`).

## 5. Ejemplos

```ts
export function getVisibleTiles(camera: PerspectiveCamera, level: TileLevel): TileKey[] {
  if (level.index < 0) return [];
  if (!level.isLoaded) return [];

  return level.faces.flatMap((face) => face.tilesInFrustum(camera));
}
```

```tsx
export function SceneList({ tourId }: SceneListProps): JSX.Element {
  const { data: scenes } = useScenes(tourId);
  const selectScene = useEditorStore((state) => state.selectScene);
  const { t } = useTranslation();

  if (!scenes) return <SceneListSkeleton />;

  return (
    <Panel title={t('editor.scenes.title')}>
      {scenes.map((scene) => (
        <SceneRow key={scene.id} scene={scene} onSelect={selectScene} />
      ))}
    </Panel>
  );
}
```

## 6. Sin comentarios

El código se explica con nombres. Permitidos únicamente: encabezados de licencia, la justificación de `@ts-expect-error` o `eslint-disable`, y TSDoc en la API pública de `packages/viewer-core`.
