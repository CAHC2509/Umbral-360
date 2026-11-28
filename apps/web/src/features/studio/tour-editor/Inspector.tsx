import type { Hotspot, HotspotType, Product, Scene, Tour } from '@umbral/schema';
import { isSafeWebUrl } from '@umbral/schema';
import { localize } from '@umbral/schema';
import { Button, Field, Input, Tags, Textarea } from '@umbral/ui';
import type { Viewer } from '@umbral/viewer-core';
import { Crosshair, Flag, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../../i18n/use-locale';
import { convertHotspot } from './editor-model';

const TYPES: HotspotType[] = ['product', 'info', 'scene-link', 'video', 'link'];

const SELECT =
  'h-10 w-full rounded-[var(--radius-control)] border border-line bg-ink-850 px-2 text-sm';

export type InspectorProps = {
  tour: Tour;
  scene: Scene;
  hotspot: Hotspot | null;
  products: Product[];
  viewer: Viewer | null;
  readOnly: boolean;
  onHotspotChange: (hotspot: Hotspot) => void;
  onHotspotDelete: (hotspotId: string) => void;
  onSceneChange: (scene: Scene) => void;
  onSetStart: (sceneId: string) => void;
  onSceneDelete: (sceneId: string) => void;
};

export function Inspector(props: InspectorProps): ReactNode {
  const { t } = useTranslation();
  return (
    <fieldset disabled={props.readOnly} className="flex min-w-0 flex-col gap-4">
      <legend className="sr-only">{t('studio.editor.inspector')}</legend>
      {props.hotspot ? (
        <HotspotInspector {...props} hotspot={props.hotspot} />
      ) : (
        <SceneInspector {...props} />
      )}
    </fieldset>
  );
}

function HotspotInspector({
  tour,
  scene,
  hotspot,
  products,
  onHotspotChange,
  onHotspotDelete,
}: InspectorProps & { hotspot: Hotspot }): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const otherScenes = tour.scenes.filter((candidate) => candidate.id !== scene.id);

  return (
    <>
      <Field label={t('studio.editor.hotspotType')}>
        {(id) => (
          <select
            id={id}
            className={SELECT}
            value={hotspot.type}
            onChange={(event) => {
              onHotspotChange(
                convertHotspot(hotspot, event.target.value as HotspotType, {
                  productId: products[0]?.id ?? '',
                  sceneId: otherScenes[0]?.id ?? '',
                }),
              );
            }}
          >
            {TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`studio.editor.types.${type}`)}
              </option>
            ))}
          </select>
        )}
      </Field>

      {hotspot.type === 'product' ? (
        <Field label={t('studio.editor.product')}>
          {(id) => (
            <select
              id={id}
              className={SELECT}
              value={hotspot.productId}
              onChange={(event) => {
                const product = products.find((candidate) => candidate.id === event.target.value);
                onHotspotChange({
                  ...hotspot,
                  productId: event.target.value,
                  label: product ? { ...product.name } : hotspot.label,
                });
              }}
            >
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {localize(product.name, locale)}
                  {product.approved ? '' : ' ⚠'}
                </option>
              ))}
            </select>
          )}
        </Field>
      ) : null}

      {hotspot.type === 'scene-link' ? (
        <Field label={t('studio.editor.targetScene')}>
          {(id) => (
            <select
              id={id}
              className={SELECT}
              value={hotspot.targetSceneId}
              onChange={(event) => {
                const target = tour.scenes.find((candidate) => candidate.id === event.target.value);
                onHotspotChange({
                  ...hotspot,
                  targetSceneId: event.target.value,
                  label: target ? { ...target.name } : hotspot.label,
                });
              }}
            >
              {otherScenes.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {localize(candidate.name, locale)}
                </option>
              ))}
            </select>
          )}
        </Field>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <Field label={t('studio.editor.labelEs')}>
          {(id) => (
            <Input
              id={id}
              value={hotspot.label.es}
              onChange={(event) => {
                onHotspotChange({
                  ...hotspot,
                  label: { ...hotspot.label, es: event.target.value },
                });
              }}
            />
          )}
        </Field>
        <Field label={t('studio.editor.labelEn')}>
          {(id) => (
            <Input
              id={id}
              value={hotspot.label.en}
              onChange={(event) => {
                onHotspotChange({
                  ...hotspot,
                  label: { ...hotspot.label, en: event.target.value },
                });
              }}
            />
          )}
        </Field>
      </div>

      {hotspot.type === 'info' ? (
        <>
          <Field label={t('studio.editor.bodyEs')}>
            {(id) => (
              <Textarea
                id={id}
                value={hotspot.body.es}
                onChange={(event) => {
                  onHotspotChange({
                    ...hotspot,
                    body: { ...hotspot.body, es: event.target.value },
                  });
                }}
              />
            )}
          </Field>
          <Field label={t('studio.editor.bodyEn')}>
            {(id) => (
              <Textarea
                id={id}
                value={hotspot.body.en}
                onChange={(event) => {
                  onHotspotChange({
                    ...hotspot,
                    body: { ...hotspot.body, en: event.target.value },
                  });
                }}
              />
            )}
          </Field>
        </>
      ) : null}

      {hotspot.type === 'video' ? (
        <Field label={t('studio.editor.videoUrl')}>
          {(id) => (
            <Input
              id={id}
              value={hotspot.videoUrl}
              className="font-mono text-xs"
              onChange={(event) => {
                onHotspotChange({ ...hotspot, videoUrl: event.target.value });
              }}
            />
          )}
        </Field>
      ) : null}

      {hotspot.type === 'link' ? (
        <Field
          label={t('studio.editor.linkUrl')}
          error={
            hotspot.url && !isSafeWebUrl(hotspot.url)
              ? t('studio.editor.linkUrlInvalid')
              : undefined
          }
        >
          {(id) => (
            <Input
              id={id}
              type="url"
              value={hotspot.url}
              className="font-mono text-xs"
              onChange={(event) => {
                onHotspotChange({ ...hotspot, url: event.target.value });
              }}
            />
          )}
        </Field>
      ) : null}

      <div>
        <p className="text-xs font-medium tracking-wide text-fg-muted uppercase">
          {t('studio.editor.position')}
        </p>
        <div className="mt-1.5 grid grid-cols-2 gap-3">
          <Field label={t('studio.editor.yaw')}>
            {(id) => (
              <Input
                id={id}
                type="number"
                step={0.5}
                min={-180}
                max={180}
                value={hotspot.yaw}
                className="font-mono"
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isFinite(value) && value >= -180 && value <= 180)
                    onHotspotChange({ ...hotspot, yaw: value });
                }}
              />
            )}
          </Field>
          <Field label={t('studio.editor.pitch')}>
            {(id) => (
              <Input
                id={id}
                type="number"
                step={0.5}
                min={-89}
                max={89}
                value={hotspot.pitch}
                className="font-mono"
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isFinite(value) && value >= -89 && value <= 89)
                    onHotspotChange({ ...hotspot, pitch: value });
                }}
              />
            )}
          </Field>
        </div>
        <p className="mt-1.5 text-xs text-fg-subtle">{t('studio.editor.dragHint')}</p>
      </div>

      <Button
        variant="danger"
        size="sm"
        icon={<Trash2 />}
        onClick={() => {
          onHotspotDelete(hotspot.id);
        }}
      >
        {t('studio.editor.deleteHotspot')}
      </Button>
    </>
  );
}

function SceneInspector({
  tour,
  scene,
  viewer,
  onSceneChange,
  onSetStart,
  onSceneDelete,
}: InspectorProps): ReactNode {
  const { t } = useTranslation();
  return (
    <>
      <p className="text-sm text-fg-muted">{t('studio.editor.nothingSelected')}</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('studio.editor.sceneNameEs')}>
          {(id) => (
            <Input
              id={id}
              value={scene.name.es}
              onChange={(event) => {
                onSceneChange({ ...scene, name: { ...scene.name, es: event.target.value } });
              }}
            />
          )}
        </Field>
        <Field label={t('studio.editor.sceneNameEn')}>
          {(id) => (
            <Input
              id={id}
              value={scene.name.en}
              onChange={(event) => {
                onSceneChange({ ...scene, name: { ...scene.name, en: event.target.value } });
              }}
            />
          )}
        </Field>
      </div>
      <Field label={t('studio.editor.sceneDescriptionEs')}>
        {(id) => (
          <Textarea
            id={id}
            value={scene.description.es}
            onChange={(event) => {
              onSceneChange({
                ...scene,
                description: { ...scene.description, es: event.target.value },
              });
            }}
          />
        )}
      </Field>
      <Field label={t('studio.editor.sceneDescriptionEn')}>
        {(id) => (
          <Textarea
            id={id}
            value={scene.description.en}
            onChange={(event) => {
              onSceneChange({
                ...scene,
                description: { ...scene.description, en: event.target.value },
              });
            }}
          />
        )}
      </Field>
      <Button
        size="sm"
        icon={<Crosshair />}
        disabled={!viewer}
        onClick={() => {
          if (!viewer) return;
          const view = viewer.getView();
          onSceneChange({
            ...scene,
            initialView: {
              yaw: Math.round(view.yaw * 10) / 10,
              pitch: Math.round(view.pitch * 10) / 10,
              fov: Math.round(view.fov),
            },
          });
        }}
      >
        {t('studio.editor.useCurrentView')}
      </Button>
      <Tags
        variant="data"
        items={[
          'yaw ' + String(scene.initialView.yaw) + '°',
          'pitch ' + String(scene.initialView.pitch) + '°',
          'fov ' + String(scene.initialView.fov) + '°',
        ]}
      />
      {tour.startSceneId !== scene.id ? (
        <Button
          size="sm"
          variant="ghost"
          icon={<Flag />}
          onClick={() => {
            onSetStart(scene.id);
          }}
        >
          {t('studio.editor.setStart')}
        </Button>
      ) : null}
      {tour.scenes.length > 1 ? (
        <Button
          size="sm"
          variant="danger"
          icon={<Trash2 />}
          onClick={() => {
            onSceneDelete(scene.id);
          }}
        >
          {t('studio.editor.deleteScene')}
        </Button>
      ) : null}
    </>
  );
}
