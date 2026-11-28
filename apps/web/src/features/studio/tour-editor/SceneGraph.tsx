import type { Tour } from '@umbral/schema';
import { localize } from '@umbral/schema';
import { cn } from '@umbral/ui';
import type { Connection, Edge, Node, NodeProps } from '@xyflow/react';
import { Background, Controls, Handle, Position, ReactFlow, useNodesState } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { ReactNode } from 'react';
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../../i18n/use-locale';

type SceneNodeData = {
  name: string;
  thumb: string | null;
  isStart: boolean;
  selected: boolean;
  startLabel: string;
};
type SceneNode = Node<SceneNodeData, 'scene'>;

const COLUMNS = 2;
const NODE_SPACING = { x: 220, y: 150 };

function SceneNodeView({ data }: NodeProps<SceneNode>): ReactNode {
  return (
    <div
      className={cn(
        'w-44 overflow-hidden rounded-lg border bg-ink-850 text-fg shadow-glass',
        data.selected ? 'border-accent ring-2 ring-accent/40' : 'border-line-strong',
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!size-3 !border-2 !border-ink-950 !bg-accent"
      />
      <div className="aspect-[2/1] bg-ink-800">
        {data.thumb ? (
          <img src={data.thumb} alt="" className="size-full object-cover" draggable={false} />
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
        <span className="truncate font-medium">{data.name}</span>
        {data.isStart ? (
          <span className="shrink-0 rounded bg-accent px-1.5 text-[10px] text-on-accent">
            {data.startLabel}
          </span>
        ) : null}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!size-3 !border-2 !border-ink-950 !bg-accent"
      />
    </div>
  );
}

const NODE_TYPES = { scene: SceneNodeView };

export type SceneGraphProps = {
  tour: Tour;
  selectedSceneId: string;
  readOnly: boolean;
  onSelectScene: (sceneId: string) => void;
  onLink: (sourceId: string, targetId: string) => void;
  onUnlink: (sourceId: string, targetId: string) => void;
};

export function SceneGraph({
  tour,
  selectedSceneId,
  readOnly,
  onSelectScene,
  onLink,
  onUnlink,
}: SceneGraphProps): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();

  const computed = useMemo<SceneNode[]>(
    () =>
      tour.scenes.map((scene, index) => ({
        id: scene.id,
        type: 'scene',
        position: {
          x: (index % COLUMNS) * NODE_SPACING.x,
          y: Math.floor(index / COLUMNS) * NODE_SPACING.y + (index % COLUMNS) * 40,
        },
        data: {
          name: localize(scene.name, locale),
          thumb:
            scene.panorama.type === 'tiles' && !scene.panorama.baseUrl.startsWith('local-tiles/')
              ? scene.panorama.previewUrl.replace('preview.webp', 'thumb.webp')
              : null,
          isStart: scene.id === tour.startSceneId,
          selected: scene.id === selectedSceneId,
          startLabel: t('studio.editor.start'),
        },
      })),
    [tour, selectedSceneId, locale, t],
  );
  const [nodes, setNodes, onNodesChange] = useNodesState<SceneNode>(computed);

  useEffect(() => {
    setNodes((current) =>
      computed.map((node) => {
        const existing = current.find((candidate) => candidate.id === node.id);
        return existing ? { ...node, position: existing.position } : node;
      }),
    );
  }, [computed, setNodes]);

  const edges = useMemo<Edge[]>(
    () =>
      tour.scenes.flatMap((scene) =>
        scene.hotspots.flatMap((hotspot) =>
          hotspot.type === 'scene-link'
            ? [
                {
                  id: `${scene.id}->${hotspot.targetSceneId}`,
                  source: scene.id,
                  target: hotspot.targetSceneId,
                  animated: scene.id === selectedSceneId,
                  style: { stroke: 'var(--color-accent)', strokeWidth: 2 },
                },
              ]
            : [],
        ),
      ),
    [tour, selectedSceneId],
  );

  return (
    <div className="flex h-full flex-col">
      <div
        className="min-h-0 flex-1 overflow-hidden rounded-[var(--radius-control)] border border-line"
        style={{ colorScheme: 'dark' }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          onNodesChange={onNodesChange}
          nodesConnectable={!readOnly}
          onConnect={(connection: Connection) => {
            onLink(connection.source, connection.target);
          }}
          onEdgesDelete={(deleted) => {
            if (readOnly) return;
            for (const edge of deleted) onUnlink(edge.source, edge.target);
          }}
          onNodeClick={(_, node) => {
            onSelectScene(node.id);
          }}
          fitView
          fitViewOptions={{ padding: 0.25 }}
        >
          <Background gap={18} color="rgba(255,255,255,0.08)" />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
      {!readOnly ? (
        <p className="mt-2 text-xs text-fg-subtle">{t('studio.editor.graphHint')}</p>
      ) : null}
    </div>
  );
}
