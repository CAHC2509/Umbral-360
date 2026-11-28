import type { Avatar, AvatarLook, AvatarPortrait, PortraitTemperament } from '@umbral/schema';
import {
  HAIR_STYLES,
  PORTRAIT_TEMPERAMENTS,
  avatarSchema,
  localize,
  roleAtLeast,
} from '@umbral/schema';
import { Button, Field, Glass, Input, Textarea } from '@umbral/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../../i18n/use-locale';
import { AvatarFigure } from '../../avatar/AvatarFigure';
import { useStudioRepository } from '../data/repository-context';
import type { Membership } from '../data/studio-repository';

const DEFAULT_LOOK: AvatarLook = {
  skin: '#D9A27E',
  hair: '#2B1D14',
  hairStyle: 'short',
  outfit: '#3A5BFF',
};

export function AvatarsPanel({ membership }: { membership: Membership }): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const repository = useStudioRepository();
  const tenantId = membership.tenant.id;
  const avatars = useQuery({
    queryKey: ['avatars', tenantId],
    queryFn: () => repository.listAvatars(tenantId),
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = avatars.data?.find((avatar) => avatar.id === selectedId) ?? avatars.data?.[0];

  return (
    <section>
      <p className="max-w-2xl text-sm text-fg-muted">{t('studio.avatars.lede')}</p>
      <div className="mt-5 grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        <ul className="flex flex-col gap-2">
          {avatars.data?.map((avatar) => (
            <li key={avatar.id}>
              <button
                type="button"
                aria-pressed={selected?.id === avatar.id}
                onClick={() => {
                  setSelectedId(avatar.id);
                }}
                className="flex w-full items-center gap-3 rounded-[var(--radius-panel)] border border-line p-2.5 text-left hover:bg-white/5 aria-pressed:border-accent aria-pressed:bg-accent-soft"
              >
                <span
                  className="size-10 shrink-0 rounded-full"
                  style={{ background: avatar.color }}
                  aria-hidden
                />
                <span>
                  <span className="block font-medium">{avatar.name}</span>
                  <span className="block text-xs text-fg-muted">
                    {localize(avatar.role, locale)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {selected ? (
          <AvatarForm
            key={selected.id}
            avatar={selected}
            readOnly={!roleAtLeast(membership.role, 'editor')}
          />
        ) : null}
      </div>
    </section>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}): ReactNode {
  return (
    <label className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-line px-3 py-2 text-sm">
      {label}
      <input
        type="color"
        value={value}
        onChange={(event) => {
          onChange(event.target.value.toUpperCase());
        }}
        className="h-7 w-10 cursor-pointer rounded border-0 bg-transparent"
      />
    </label>
  );
}

function PortraitFields({
  portrait,
  color,
  readOnly,
  onColor,
  onTemperament,
}: {
  portrait: AvatarPortrait;
  color: string;
  readOnly: boolean;
  onColor: (color: string) => void;
  onTemperament: (temperament: PortraitTemperament) => void;
}): ReactNode {
  const { t } = useTranslation();
  return (
    <fieldset disabled={readOnly} className="flex w-full flex-col gap-2">
      <legend className="mb-1 text-xs font-medium tracking-wide text-fg-muted uppercase">
        {t('studio.avatars.animated')}
      </legend>
      <ColorField label={t('studio.avatars.color')} value={color} onChange={onColor} />
      <label className="flex flex-col gap-1.5 rounded-[var(--radius-control)] border border-line px-3 py-2 text-sm">
        <span className="flex items-center justify-between gap-3">
          {t('studio.avatars.temperament')}
          <select
            value={portrait.temperament}
            onChange={(event) => {
              onTemperament(event.target.value as PortraitTemperament);
            }}
            className="rounded border border-line bg-ink-850 px-2 py-1 text-sm"
          >
            {PORTRAIT_TEMPERAMENTS.map((temperament) => (
              <option key={temperament} value={temperament}>
                {t(`studio.avatars.temperaments.${temperament}`)}
              </option>
            ))}
          </select>
        </span>
        <span className="text-xs text-fg-subtle">{t('studio.avatars.temperamentHint')}</span>
      </label>
    </fieldset>
  );
}

function AvatarForm({
  avatar: initial,
  readOnly,
}: {
  avatar: Avatar;
  readOnly: boolean;
}): ReactNode {
  const { t } = useTranslation();
  const repository = useStudioRepository();
  const queryClient = useQueryClient();
  const [avatar, setAvatar] = useState(initial);
  const [preview, setPreview] = useState(initial);
  const [previewCue, setPreviewCue] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const look = avatar.look ?? DEFAULT_LOOK;
  const validation = avatarSchema.safeParse(avatar);

  const patch = (changes: Partial<Avatar>): void => {
    setAvatar((current) => ({ ...current, ...changes }));
    setNotice(null);
  };
  const patchShown = (changes: Partial<Avatar>): void => {
    const next = { ...avatar, ...changes };
    setAvatar(next);
    setPreview(next);
    setNotice(null);
  };
  const patchLook = (changes: Partial<AvatarLook>): void => {
    const next = { ...avatar, look: { ...look, ...changes } };
    setAvatar(next);
    setPreview(next);
  };

  const save = useMutation({
    mutationFn: () => repository.saveAvatar(avatarSchema.parse(avatar)),
    onSuccess: async () => {
      setNotice(t('studio.avatars.saved'));
      await queryClient.invalidateQueries({ queryKey: ['avatars', avatar.tenantId] });
    },
  });

  const text = (key: 'role' | 'persona' | 'greeting', lang: 'es' | 'en', value: string): void => {
    patch({ [key]: { ...avatar[key], [lang]: value } });
  };

  return (
    <Glass strong className="grid gap-5 p-5 md:grid-cols-[220px_minmax(0,1fr)]">
      <div className="flex flex-col items-center gap-3">
        <AvatarFigure
          avatar={{ ...preview, modelUrl: '' }}
          framing="bust"
          cue={previewCue}
          className="size-52 rounded-[var(--radius-panel)]"
        />
        {avatar.portrait ? (
          <PortraitFields
            portrait={avatar.portrait}
            color={avatar.color}
            readOnly={readOnly}
            onColor={(color) => {
              patchShown({ color });
            }}
            onTemperament={(temperament) => {
              if (!avatar.portrait) return;
              patchShown({ portrait: { ...avatar.portrait, temperament } });
              setPreviewCue((count) => count + 1);
            }}
          />
        ) : (
          <fieldset disabled={readOnly} className="flex w-full flex-col gap-2">
            <legend className="mb-1 text-xs font-medium tracking-wide text-fg-muted uppercase">
              {t('studio.avatars.look')}
            </legend>
            <ColorField
              label={t('studio.avatars.skin')}
              value={look.skin}
              onChange={(skin) => {
                patchLook({ skin });
              }}
            />
            <ColorField
              label={t('studio.avatars.hair')}
              value={look.hair}
              onChange={(hair) => {
                patchLook({ hair });
              }}
            />
            <ColorField
              label={t('studio.avatars.outfit')}
              value={look.outfit}
              onChange={(outfit) => {
                patchLook({ outfit });
                patch({ color: outfit });
              }}
            />
            <label className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-line px-3 py-2 text-sm">
              {t('studio.avatars.hairStyle')}
              <select
                value={look.hairStyle}
                onChange={(event) => {
                  patchLook({ hairStyle: event.target.value as AvatarLook['hairStyle'] });
                }}
                className="rounded border border-line bg-ink-850 px-2 py-1 text-sm"
              >
                {HAIR_STYLES.map((style) => (
                  <option key={style} value={style}>
                    {t(`studio.avatars.hairStyles.${style}`)}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
        )}
      </div>
      <fieldset disabled={readOnly} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Field label={t('studio.avatars.name')}>
          {(id) => (
            <Input
              id={id}
              value={avatar.name}
              onChange={(event) => {
                patch({ name: event.target.value });
              }}
            />
          )}
        </Field>
        <Field label={t('studio.avatars.model')} hint={t('studio.avatars.modelHint')}>
          {(id, describedBy) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              value={avatar.modelUrl}
              className="font-mono text-xs"
              onChange={(event) => {
                patch({ modelUrl: event.target.value });
              }}
            />
          )}
        </Field>
        <Field label={t('studio.avatars.roleEs')}>
          {(id) => (
            <Input
              id={id}
              value={avatar.role.es}
              onChange={(event) => {
                text('role', 'es', event.target.value);
              }}
            />
          )}
        </Field>
        <Field label={t('studio.avatars.roleEn')}>
          {(id) => (
            <Input
              id={id}
              value={avatar.role.en}
              onChange={(event) => {
                text('role', 'en', event.target.value);
              }}
            />
          )}
        </Field>
        <Field label={t('studio.avatars.personaEs')} className="sm:col-span-2">
          {(id) => (
            <Textarea
              id={id}
              value={avatar.persona.es}
              onChange={(event) => {
                text('persona', 'es', event.target.value);
              }}
            />
          )}
        </Field>
        <Field label={t('studio.avatars.personaEn')} className="sm:col-span-2">
          {(id) => (
            <Textarea
              id={id}
              value={avatar.persona.en}
              onChange={(event) => {
                text('persona', 'en', event.target.value);
              }}
            />
          )}
        </Field>
        <Field label={t('studio.avatars.greetingEs')}>
          {(id) => (
            <Textarea
              id={id}
              value={avatar.greeting.es}
              onChange={(event) => {
                text('greeting', 'es', event.target.value);
              }}
            />
          )}
        </Field>
        <Field label={t('studio.avatars.greetingEn')}>
          {(id) => (
            <Textarea
              id={id}
              value={avatar.greeting.en}
              onChange={(event) => {
                text('greeting', 'en', event.target.value);
              }}
            />
          )}
        </Field>
        <Field label={t('studio.avatars.voiceEs')}>
          {(id) => (
            <Input
              id={id}
              value={avatar.voice.es}
              className="font-mono text-xs"
              onChange={(event) => {
                patch({ voice: { ...avatar.voice, es: event.target.value } });
              }}
            />
          )}
        </Field>
        <Field label={t('studio.avatars.voiceEn')}>
          {(id) => (
            <Input
              id={id}
              value={avatar.voice.en}
              className="font-mono text-xs"
              onChange={(event) => {
                patch({ voice: { ...avatar.voice, en: event.target.value } });
              }}
            />
          )}
        </Field>
        <div className="flex items-center justify-end gap-3 sm:col-span-2">
          {notice ? (
            <span className="text-sm text-success" role="status">
              {notice}
            </span>
          ) : null}
          {save.error ? (
            <span className="text-sm text-danger">{t('studio.errors.permission')}</span>
          ) : null}
          {!readOnly ? (
            <Button
              variant="primary"
              disabled={!validation.success || save.isPending}
              onClick={() => {
                save.mutate();
              }}
            >
              {t('studio.avatars.save')}
            </Button>
          ) : null}
        </div>
      </fieldset>
    </Glass>
  );
}
