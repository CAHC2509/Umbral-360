import { localize, roleAtLeast, slugSchema } from '@umbral/schema';
import { Badge, Button, Dialog, Field, Glass, Input, Spinner, Tags } from '@umbral/ui';
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ExternalLink, LogOut, Pencil, Plus, RotateCcw } from 'lucide-react';
import { Tabs } from 'radix-ui';
import type { CSSProperties, ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitch } from '../../i18n/LanguageSwitch';
import { useLocale } from '../../i18n/use-locale';
import { AvatarsPanel } from './avatars/AvatarsPanel';
import { CatalogPanel } from './catalog/CatalogPanel';
import {
  StudioRepositoryContext,
  createStudioRepository,
  useStudioRepository,
} from './data/repository-context';
import type { Membership, StudioSession } from './data/studio-repository';
import { TeamPanel } from './team/TeamPanel';
import { UsagePanel } from './usage/UsagePanel';
import { TourEditor } from './tour-editor/TourEditor';

function StudioProviders({ children }: { children: ReactNode }): ReactNode {
  const [repository] = useState(createStudioRepository);
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { refetchOnWindowFocus: false, retry: false } },
      }),
  );
  return (
    <StudioRepositoryContext.Provider value={repository}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </StudioRepositoryContext.Provider>
  );
}

function useSession() {
  const repository = useStudioRepository();
  return useQuery({ queryKey: ['session'], queryFn: () => repository.getSession() });
}

function SessionGate({ children }: { children: (session: StudioSession) => ReactNode }): ReactNode {
  const { t } = useTranslation();
  const session = useSession();
  if (session.isPending) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Spinner label={t('common.loading')} />
      </div>
    );
  }
  if (!session.data) return <SignIn />;
  return children(session.data);
}

export function StudioApp(): ReactNode {
  return (
    <StudioProviders>
      <SessionGate>{(session) => <Dashboard session={session} />}</SessionGate>
    </StudioProviders>
  );
}

export function StudioTourRoute(): ReactNode {
  const { tenant, tour } = useParams({ from: '/studio/$tenant/$tour' });
  return (
    <StudioProviders>
      <SessionGate>
        {(session) => {
          const membership = session.memberships.find((entry) => entry.tenant.slug === tenant);
          return membership ? (
            <TourEditor membership={membership} tourId={tour} />
          ) : (
            <Dashboard session={session} />
          );
        }}
      </SessionGate>
    </StudioProviders>
  );
}

function EmailSignIn(): ReactNode {
  const { t } = useTranslation();
  const repository = useStudioRepository();
  const [email, setEmail] = useState('');
  const send = useMutation({
    mutationFn: () => repository.signInWithEmail?.(email) ?? Promise.resolve(),
  });
  if (!repository.signInWithEmail) return null;
  return (
    <form
      className="mt-6 flex flex-col gap-3 border-t border-line pt-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (email.includes('@')) send.mutate();
      }}
    >
      <Field label={t('studio.emailLabel')}>
        {(id) => (
          <Input
            id={id}
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
            }}
          />
        )}
      </Field>
      <Button type="submit" disabled={send.isPending}>
        {t('studio.sendLink')}
      </Button>
      {send.isSuccess ? (
        <p className="text-sm text-success motion-rise" role="status">
          {t('studio.linkSent')}
        </p>
      ) : null}
      {send.error ? <p className="text-sm text-danger motion-rise">{send.error.message}</p> : null}
    </form>
  );
}

function SignIn(): ReactNode {
  const { t } = useTranslation();
  const repository = useStudioRepository();
  const queryClient = useQueryClient();
  const signIn = useMutation({
    mutationFn: () => repository.signInDemo(),
    onSuccess: (session) => {
      queryClient.setQueryData(['session'], session);
    },
  });
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden p-5">
      <img
        src="/tours/museo-arcilla/sculpture-room/preview.webp"
        alt=""
        className="absolute inset-0 -z-10 size-full object-cover opacity-25"
      />
      <Glass strong className="w-[min(94vw,440px)] p-7">
        <p className="flex items-center gap-2 font-semibold">
          <img src="/favicon.svg" alt="" className="size-6" /> Umbral {t('studio.name')}
        </p>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">{t('studio.signInTitle')}</h1>
        <p className="mt-2 text-sm leading-relaxed text-fg-muted">{t('studio.signInLede')}</p>
        <Button
          variant="primary"
          size="lg"
          className="mt-6 w-full"
          disabled={signIn.isPending}
          onClick={() => {
            signIn.mutate();
          }}
        >
          {t('studio.signInDemo')}
        </Button>
        {signIn.error ? <p className="mt-3 text-sm text-danger">{signIn.error.message}</p> : null}
        {repository.mode === 'local' ? (
          <p className="mt-3 text-center text-xs text-fg-subtle">{t('studio.localModeNote')}</p>
        ) : (
          <EmailSignIn />
        )}
      </Glass>
    </main>
  );
}

export function StudioHeader({
  session,
  membership,
  onTenantChange,
  children,
}: {
  session: StudioSession;
  membership: Membership;
  onTenantChange?: (tenantId: string) => void;
  children?: ReactNode;
}): ReactNode {
  const { t } = useTranslation();
  const repository = useStudioRepository();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <header className="flex flex-wrap items-center gap-3 border-b border-line bg-ink-900 px-4 py-2.5">
      <Link to="/" className="flex items-center gap-2 font-semibold">
        <img src="/favicon.svg" alt="" className="size-6" />
        <span>
          Umbral <span className="text-fg-muted">{t('studio.name')}</span>
        </span>
      </Link>
      {onTenantChange ? (
        <label className="ml-2 flex items-center gap-2 text-xs text-fg-muted">
          {t('studio.client')}
          <select
            value={membership.tenant.id}
            onChange={(event) => {
              onTenantChange(event.target.value);
            }}
            className="h-8 rounded-md border border-line bg-ink-850 px-2 text-sm text-fg"
          >
            {session.memberships.map((entry) => (
              <option key={entry.tenant.id} value={entry.tenant.id}>
                {entry.tenant.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <span className="ml-2 text-sm text-fg-muted">{membership.tenant.name}</span>
      )}
      <Badge tone={membership.role === 'owner' ? 'accent' : 'neutral'}>
        {t(`studio.role.${membership.role}`)}
      </Badge>
      {children}
      <span className="flex-1" />
      {notice ? (
        <span className="text-xs text-success motion-rise" role="status">
          {notice}
        </span>
      ) : null}
      <span className="hidden text-xs text-fg-subtle lg:inline">{t('studio.localModeNote')}</span>
      <Button
        size="sm"
        variant="ghost"
        icon={<RotateCcw />}
        onClick={() => {
          void repository.resetDemo().then(async () => {
            await queryClient.invalidateQueries();
            setNotice(t('studio.resetDone'));
          });
        }}
      >
        {t('studio.resetDemo')}
      </Button>
      <LanguageSwitch />
      <Button
        size="sm"
        variant="ghost"
        icon={<LogOut />}
        onClick={() => {
          void repository.signOut().then(() => {
            queryClient.setQueryData(['session'], null);
          });
        }}
      >
        {t('studio.signOut')}
      </Button>
      <span className="sr-only">{session.email}</span>
    </header>
  );
}

function Dashboard({ session }: { session: StudioSession }): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const [tenantId, setTenantId] = useState(session.memberships[0]?.tenant.id ?? '');
  const membership =
    session.memberships.find((entry) => entry.tenant.id === tenantId) ?? session.memberships[0];
  if (!membership) return null;

  return (
    <div
      className="brand-scope flex min-h-dvh flex-col"
      style={{ '--brand-accent': membership.tenant.brand.accent } as CSSProperties}
    >
      <StudioHeader session={session} membership={membership} onTenantChange={setTenantId} />
      <Tabs.Root
        defaultValue="tours"
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{membership.tenant.name}</h1>
            <p className="text-sm text-fg-muted">
              {localize(membership.tenant.brand.tagline, locale)}
            </p>
          </div>
          <Tabs.List
            className="flex gap-1 rounded-[var(--radius-control)] border border-line bg-ink-900 p-1"
            aria-label={membership.tenant.name}
          >
            {(['tours', 'catalog', 'avatars', 'team', 'usage'] as const).map((tab) => (
              <Tabs.Trigger
                key={tab}
                value={tab}
                className="rounded-md px-3 py-1.5 text-sm text-fg-muted motion-press hover:text-fg data-[state=active]:bg-accent data-[state=active]:text-on-accent"
              >
                {t(`studio.tabs.${tab}`)}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </div>
        {!roleAtLeast(membership.role, 'editor') ? (
          <p className="mt-4 text-sm text-warning">{t('studio.readOnly')}</p>
        ) : null}
        <Tabs.Content value="tours" className="mt-6 outline-none motion-rise">
          <ToursPanel key={membership.tenant.id} membership={membership} />
        </Tabs.Content>
        <Tabs.Content value="catalog" className="mt-6 outline-none motion-rise">
          <CatalogPanel key={membership.tenant.id} membership={membership} />
        </Tabs.Content>
        <Tabs.Content value="avatars" className="mt-6 outline-none motion-rise">
          <AvatarsPanel key={membership.tenant.id} membership={membership} />
        </Tabs.Content>
        <Tabs.Content value="team" className="mt-6 outline-none motion-rise">
          <TeamPanel
            key={membership.tenant.id}
            membership={membership}
            currentUserId={session.userId}
          />
        </Tabs.Content>
        <Tabs.Content value="usage" className="mt-6 outline-none motion-rise">
          <UsagePanel key={membership.tenant.id} membership={membership} />
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}

function ToursPanel({ membership }: { membership: Membership }): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const repository = useStudioRepository();
  const navigate = useNavigate();
  const tenantId = membership.tenant.id;
  const tours = useQuery({
    queryKey: ['tours', tenantId],
    queryFn: () => repository.listTours(tenantId),
  });
  const [creating, setCreating] = useState(false);
  const canEdit = roleAtLeast(membership.role, 'editor');

  return (
    <section>
      <div className="flex justify-end">
        {canEdit ? (
          <Button
            variant="primary"
            icon={<Plus />}
            onClick={() => {
              setCreating(true);
            }}
          >
            {t('studio.tours.new')}
          </Button>
        ) : null}
      </div>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tours.data?.map(({ tour, publishedVersion, updatedAt }) => {
          const firstScene =
            tour.scenes.find((scene) => scene.id === tour.startSceneId) ?? tour.scenes[0];
          const thumb =
            firstScene?.panorama.type === 'tiles'
              ? firstScene.panorama.previewUrl
              : (firstScene?.panorama.previewUrl ?? firstScene?.panorama.url);
          return (
            <li
              key={tour.id}
              className="overflow-hidden rounded-[var(--radius-panel)] border border-line bg-ink-900"
            >
              <div className="aspect-[2/1] bg-ink-800">
                {thumb && !thumb.startsWith('local-tiles/') ? (
                  <img src={thumb} alt="" className="size-full object-cover" />
                ) : null}
              </div>
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold">{localize(tour.title, locale)}</h2>
                  <Badge tone={publishedVersion ? 'success' : 'neutral'}>
                    {publishedVersion
                      ? t('studio.tours.live', { version: publishedVersion })
                      : t('studio.tours.notPublished')}
                  </Badge>
                </div>
                <Tags
                  variant="data"
                  items={[
                    '/' + membership.tenant.slug + '/' + tour.slug,
                    t('studio.tours.scenes', { count: tour.scenes.length }),
                  ]}
                  className="mt-1.5"
                />
                <p className="mt-1 text-xs text-fg-subtle">
                  {t('studio.tours.updated', { date: new Date(updatedAt).toLocaleString(locale) })}
                </p>
                <div className="mt-4 flex gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    icon={<Pencil />}
                    onClick={() => {
                      void navigate({
                        to: '/studio/$tenant/$tour',
                        params: { tenant: membership.tenant.slug, tour: tour.id },
                      });
                    }}
                  >
                    {t('studio.tours.edit')}
                  </Button>
                  {publishedVersion ? (
                    <Link
                      to="/t/$tenant/$tour"
                      params={{ tenant: membership.tenant.slug, tour: tour.slug }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-[13px] text-fg-muted hover:bg-white/8 hover:text-fg"
                    >
                      <ExternalLink className="size-4" aria-hidden />
                      {t('studio.tours.view')}
                    </Link>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {creating ? (
        <CreateTourDialog
          tenantId={tenantId}
          onClose={() => {
            setCreating(false);
          }}
          onCreated={(tourId) => {
            void navigate({
              to: '/studio/$tenant/$tour',
              params: { tenant: membership.tenant.slug, tour: tourId },
            });
          }}
        />
      ) : null}
    </section>
  );
}

function CreateTourDialog({
  tenantId,
  onClose,
  onCreated,
}: {
  tenantId: string;
  onClose: () => void;
  onCreated: (tourId: string) => void;
}): ReactNode {
  const { t } = useTranslation();
  const repository = useStudioRepository();
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const slugValid = slugSchema.safeParse(slug).success;
  const create = useMutation({
    mutationFn: () => repository.createTour(tenantId, slug, { es: title, en: title }),
    onSuccess: (tour) => {
      onCreated(tour.id);
    },
  });

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('studio.tours.new')}
      closeLabel={t('common.close')}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (title.trim() && slugValid) create.mutate();
        }}
      >
        <Field label={t('studio.tours.newTitle')}>
          {(id) => (
            <Input
              id={id}
              value={title}
              autoFocus
              onChange={(event) => {
                setTitle(event.target.value);
                setSlug(
                  event.target.value
                    .toLowerCase()
                    .normalize('NFD')
                    .replace(/\p{Diacritic}/gu, '')
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-|-$/g, ''),
                );
              }}
            />
          )}
        </Field>
        <Field
          label={t('studio.tours.newSlug')}
          error={slug && !slugValid ? 'a-z, 0-9, -' : undefined}
        >
          {(id, describedBy) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              value={slug}
              onChange={(event) => {
                setSlug(event.target.value);
              }}
              className="font-mono"
            />
          )}
        </Field>
        {create.error ? <p className="text-sm text-danger">{create.error.message}</p> : null}
        <Button
          type="submit"
          variant="primary"
          disabled={!title.trim() || !slugValid || create.isPending}
        >
          {t('studio.tours.create')}
        </Button>
      </form>
    </Dialog>
  );
}
