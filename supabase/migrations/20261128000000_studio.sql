alter table public.memberships add column email text;

create or replace function public.accept_invitation(invitation_token text)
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
  insert into public.memberships (tenant_id, user_id, role, email)
  values (invitation.tenant_id, auth.uid(), invitation.role, invitation.email)
  on conflict (tenant_id, user_id) do update set role = greatest(public.memberships.role, excluded.role), email = excluded.email;
  update public.invitations set accepted_at = now() where id = invitation.id;
  return invitation.tenant_id;
end
$$;

create function public.prevent_last_owner_removal() returns trigger
language plpgsql
as $$
begin
  if old.role = 'owner'
    and exists (select 1 from public.tenants t where t.id = old.tenant_id)
    and not exists (
    select 1 from public.memberships m
    where m.tenant_id = old.tenant_id and m.role = 'owner' and m.user_id <> old.user_id
  ) then
    raise exception 'A client needs at least one owner' using errcode = '23514';
  end if;
  return old;
end
$$;

create trigger memberships_keep_owner
before delete on public.memberships
for each row execute function public.prevent_last_owner_removal();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tours', 'tours', true, 5242880, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create policy tours_storage_public_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'tours');

create policy tours_storage_editor_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'tours'
    and exists (
      select 1 from public.tenants t
      where t.slug = (storage.foldername(objects.name))[1] and public.has_role(t.id, 'editor')
    )
  );
