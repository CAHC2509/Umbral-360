create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create type public.member_role as enum ('viewer', 'editor', 'owner');

create table public.tenants (
  id text primary key default gen_random_uuid()::text,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  brand jsonb not null,
  default_locale text not null default 'es' check (default_locale in ('es', 'en')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.memberships (
  tenant_id text not null references public.tenants (id) on delete cascade,
  user_id uuid not null,
  role public.member_role not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);

create table public.invitations (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants (id) on delete cascade,
  email text not null check (position('@' in email) > 1),
  role public.member_role not null,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  invited_by uuid not null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);

create table public.products (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants (id) on delete cascade,
  sku text not null,
  name jsonb not null,
  category text not null,
  summary jsonb not null,
  specs jsonb not null default '[]'::jsonb,
  price_cents integer check (price_cents is null or price_cents >= 0),
  currency char(3) not null default 'USD',
  approved boolean not null default false,
  embedding extensions.vector(1024),
  updated_at timestamptz not null default now(),
  unique (tenant_id, sku)
);
create index products_tenant_idx on public.products (tenant_id);

create table public.avatars (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index avatars_tenant_idx on public.avatars (tenant_id);

create table public.tours (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  draft jsonb not null,
  published_version integer,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (tenant_id, slug)
);

create table public.tour_versions (
  tour_id text not null references public.tours (id) on delete cascade,
  version integer not null check (version > 0),
  document jsonb not null,
  published_by uuid,
  published_at timestamptz not null default now(),
  primary key (tour_id, version)
);

create table public.usage_events (
  id bigint generated always as identity primary key,
  tenant_id text not null references public.tenants (id) on delete cascade,
  tour_id text references public.tours (id) on delete set null,
  kind text not null check (kind in ('chat', 'stt', 'tts')),
  provider text not null,
  model text not null,
  input_units integer not null default 0,
  output_units integer not null default 0,
  latency_ms integer not null default 0,
  first_token_ms integer,
  cost_usd numeric(12, 6) not null default 0,
  missing_info boolean not null default false,
  created_at timestamptz not null default now()
);
create index usage_events_tenant_time_idx on public.usage_events (tenant_id, created_at desc);

create function public.current_user_id() returns uuid
language sql stable
as $$ select auth.uid() $$;

create function public.has_role(target_tenant text, minimum public.member_role)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.memberships m
    where m.tenant_id = target_tenant
      and m.user_id = auth.uid()
      and m.role >= minimum
  )
$$;

create function public.touch_updated_at() returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

create trigger products_touch before update on public.products for each row execute function public.touch_updated_at();
create trigger avatars_touch before update on public.avatars for each row execute function public.touch_updated_at();
create trigger tours_touch before update on public.tours for each row execute function public.touch_updated_at();

alter table public.tenants enable row level security;
alter table public.memberships enable row level security;
alter table public.invitations enable row level security;
alter table public.products enable row level security;
alter table public.avatars enable row level security;
alter table public.tours enable row level security;
alter table public.tour_versions enable row level security;
alter table public.usage_events enable row level security;

create policy tenants_read on public.tenants for select to authenticated
  using (public.has_role(id, 'viewer'));
create policy tenants_update on public.tenants for update to authenticated
  using (public.has_role(id, 'owner')) with check (public.has_role(id, 'owner'));

create policy memberships_read on public.memberships for select to authenticated
  using (public.has_role(tenant_id, 'viewer'));
create policy memberships_manage on public.memberships for all to authenticated
  using (public.has_role(tenant_id, 'owner')) with check (public.has_role(tenant_id, 'owner'));

create policy invitations_manage on public.invitations for all to authenticated
  using (public.has_role(tenant_id, 'owner')) with check (public.has_role(tenant_id, 'owner'));

create policy products_read on public.products for select to authenticated
  using (public.has_role(tenant_id, 'viewer'));
create policy products_write on public.products for all to authenticated
  using (public.has_role(tenant_id, 'editor')) with check (public.has_role(tenant_id, 'editor'));

create policy avatars_read on public.avatars for select to authenticated
  using (public.has_role(tenant_id, 'viewer'));
create policy avatars_write on public.avatars for all to authenticated
  using (public.has_role(tenant_id, 'editor')) with check (public.has_role(tenant_id, 'editor'));

create policy tours_read on public.tours for select to authenticated
  using (public.has_role(tenant_id, 'viewer'));
create policy tours_write on public.tours for all to authenticated
  using (public.has_role(tenant_id, 'editor')) with check (public.has_role(tenant_id, 'editor'));

create function public.is_published_version(target_tour text, target_version integer)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.tours t where t.id = target_tour and t.published_version = target_version
  )
$$;

create policy tour_versions_public_read on public.tour_versions for select to anon, authenticated
  using (public.is_published_version(tour_id, version));
create policy tour_versions_member_read on public.tour_versions for select to authenticated
  using (exists (
    select 1 from public.tours t
    where t.id = tour_versions.tour_id and public.has_role(t.tenant_id, 'viewer')
  ));

create policy usage_events_read on public.usage_events for select to authenticated
  using (public.has_role(tenant_id, 'viewer'));

create function public.build_tour_document(target_tour text, target_version integer, at timestamptz)
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'schemaVersion', 1,
    'version', target_version,
    'publishedAt', to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'tenant', jsonb_build_object(
      'id', te.id, 'slug', te.slug, 'name', te.name, 'brand', te.brand, 'defaultLocale', te.default_locale
    ),
    'tour', t.draft || jsonb_build_object('id', t.id, 'tenantId', t.tenant_id, 'slug', t.slug),
    'products', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id, 'tenantId', p.tenant_id, 'sku', p.sku, 'name', p.name, 'category', p.category,
          'summary', p.summary, 'specs', p.specs, 'priceCents', p.price_cents,
          'currency', p.currency, 'approved', p.approved
        ) order by p.sku)
      from public.products p
      where p.tenant_id = t.tenant_id and p.approved
    ), '[]'::jsonb),
    'avatars', coalesce((
      select jsonb_agg(a.data || jsonb_build_object('id', a.id, 'tenantId', a.tenant_id) order by a.id)
      from public.avatars a
      where a.tenant_id = t.tenant_id
        and (t.draft -> 'avatarIds') ? a.id
    ), '[]'::jsonb)
  )
  from public.tours t
  join public.tenants te on te.id = t.tenant_id
  where t.id = target_tour
$$;

create function public.publish_tour(target_tour text)
returns integer
language plpgsql security definer
set search_path = public
as $$
declare
  owner_tenant text;
  next_version integer;
  published timestamptz := now();
begin
  select tenant_id into owner_tenant from public.tours where id = target_tour for update;
  if owner_tenant is null then
    raise exception 'Tour % not found', target_tour using errcode = 'P0002';
  end if;
  if auth.uid() is not null and not public.has_role(owner_tenant, 'editor') then
    raise exception 'Not allowed to publish this tour' using errcode = '42501';
  end if;

  select coalesce(max(version), 0) + 1 into next_version from public.tour_versions where tour_id = target_tour;
  insert into public.tour_versions (tour_id, version, document, published_by, published_at)
  values (target_tour, next_version, public.build_tour_document(target_tour, next_version, published), auth.uid(), published);
  update public.tours set published_version = next_version where id = target_tour;
  return next_version;
end
$$;

create function public.unpublish_tour(target_tour text)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  owner_tenant text;
begin
  select tenant_id into owner_tenant from public.tours where id = target_tour;
  if owner_tenant is null or (auth.uid() is not null and not public.has_role(owner_tenant, 'editor')) then
    raise exception 'Not allowed to unpublish this tour' using errcode = '42501';
  end if;
  update public.tours set published_version = null where id = target_tour;
end
$$;

create function public.rollback_tour(target_tour text, target_version integer)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  owner_tenant text;
begin
  select tenant_id into owner_tenant from public.tours where id = target_tour;
  if owner_tenant is null or (auth.uid() is not null and not public.has_role(owner_tenant, 'editor')) then
    raise exception 'Not allowed to change this tour' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tour_versions where tour_id = target_tour and version = target_version) then
    raise exception 'Version % does not exist', target_version using errcode = 'P0002';
  end if;
  update public.tours set published_version = target_version where id = target_tour;
end
$$;

create function public.published_tour(tenant_slug text, tour_slug text)
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select v.document
  from public.tours t
  join public.tenants te on te.id = t.tenant_id
  join public.tour_versions v on v.tour_id = t.id and v.version = t.published_version
  where te.slug = tenant_slug and t.slug = tour_slug
$$;

create function public.accept_invitation(invitation_token text)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  invitation public.invitations;
begin
  if auth.uid() is null then
    raise exception 'Sign in to accept the invitation' using errcode = '42501';
  end if;
  select * into invitation from public.invitations
  where token = invitation_token and accepted_at is null and created_at > now() - interval '7 days';
  if invitation.id is null then
    raise exception 'Invitation is invalid or expired' using errcode = 'P0002';
  end if;
  insert into public.memberships (tenant_id, user_id, role)
  values (invitation.tenant_id, auth.uid(), invitation.role)
  on conflict (tenant_id, user_id) do update set role = greatest(public.memberships.role, excluded.role);
  update public.invitations set accepted_at = now() where id = invitation.id;
  return invitation.tenant_id;
end
$$;

create function public.match_products(target_tenant text, query_embedding extensions.vector(1024), match_count integer default 5)
returns table (id text, similarity double precision)
language sql stable security definer
set search_path = public, extensions
as $$
  select p.id, 1 - (p.embedding <=> query_embedding) as similarity
  from public.products p
  where p.tenant_id = target_tenant and p.approved and p.embedding is not null
  order by p.embedding <=> query_embedding
  limit least(match_count, 20)
$$;

revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant usage on schema public to anon, authenticated;
grant select on public.tenants, public.memberships, public.products, public.avatars, public.tours, public.usage_events to authenticated;
grant insert, update, delete on public.products, public.avatars, public.tours, public.memberships, public.invitations to authenticated;
grant select on public.invitations to authenticated;
grant update on public.tenants to authenticated;
grant select on public.tour_versions to anon, authenticated;

grant execute on function public.has_role(text, public.member_role) to authenticated;
grant execute on function public.is_published_version(text, integer) to anon, authenticated;
grant execute on function public.current_user_id() to authenticated;
grant execute on function public.publish_tour(text) to authenticated;
grant execute on function public.unpublish_tour(text) to authenticated;
grant execute on function public.rollback_tour(text, integer) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.published_tour(text, text) to anon, authenticated;
