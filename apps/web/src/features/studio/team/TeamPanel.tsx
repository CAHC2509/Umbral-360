import type { Role } from '@umbral/schema';
import { ROLES, roleAtLeast } from '@umbral/schema';
import { Badge, Button, Field, Glass, Input } from '@umbral/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStudioRepository } from '../data/repository-context';
import type { Membership } from '../data/studio-repository';

export function TeamPanel({
  membership,
  currentUserId,
}: {
  membership: Membership;
  currentUserId: string;
}): ReactNode {
  const { t } = useTranslation();
  const repository = useStudioRepository();
  const queryClient = useQueryClient();
  const tenantId = membership.tenant.id;
  const isOwner = roleAtLeast(membership.role, 'owner');
  const members = useQuery({
    queryKey: ['members', tenantId],
    queryFn: () => repository.listMembers(tenantId),
  });
  const invitations = useQuery({
    queryKey: ['invitations', tenantId],
    queryFn: () => repository.listInvitations(tenantId),
    enabled: isOwner,
  });
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('editor');
  const [link, setLink] = useState<string | null>(null);

  const invite = useMutation({
    mutationFn: () => repository.invite(tenantId, email, role),
    onSuccess: async (invitation) => {
      setLink(`${window.location.origin}/studio?invitation=${invitation.token}`);
      setEmail('');
      await queryClient.invalidateQueries({ queryKey: ['invitations', tenantId] });
    },
  });
  const remove = useMutation({
    mutationFn: (userId: string) => repository.removeMember(tenantId, userId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['members', tenantId] }),
  });

  return (
    <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div>
        <p className="max-w-2xl text-sm text-fg-muted">{t('studio.team.lede')}</p>
        <ul className="mt-4 divide-y divide-line rounded-[var(--radius-panel)] border border-line">
          {members.data?.map((member) => (
            <li key={member.userId} className="flex items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1 truncate">
                {member.email}
                {member.userId === currentUserId ? (
                  <span className="ml-2 text-xs text-fg-subtle">({t('studio.team.you')})</span>
                ) : null}
              </span>
              <Badge tone={member.role === 'owner' ? 'accent' : 'neutral'}>
                {t(`studio.role.${member.role}`)}
              </Badge>
              {isOwner && member.userId !== currentUserId ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    remove.mutate(member.userId);
                  }}
                >
                  {t('studio.team.remove')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        {remove.error ? <p className="mt-2 text-sm text-danger">{remove.error.message}</p> : null}
      </div>
      {isOwner ? (
        <Glass strong className="flex flex-col gap-4 self-start p-5">
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (email.includes('@')) invite.mutate();
            }}
          >
            <Field label={t('studio.team.email')}>
              {(id) => (
                <Input
                  id={id}
                  type="email"
                  required
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                  }}
                />
              )}
            </Field>
            <label className="flex items-center justify-between text-sm">
              {t('studio.team.role')}
              <select
                value={role}
                onChange={(event) => {
                  setRole(event.target.value as Role);
                }}
                className="rounded border border-line bg-ink-850 px-2 py-1"
              >
                {ROLES.map((option) => (
                  <option key={option} value={option}>
                    {t(`studio.role.${option}`)}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" variant="primary" icon={<UserPlus />} disabled={invite.isPending}>
              {t('studio.team.invite')}
            </Button>
          </form>
          {link ? (
            <div className="rounded-[var(--radius-control)] border border-success/40 bg-success/10 p-3 text-xs">
              <p>{t('studio.team.inviteSent')}</p>
              <code className="mt-1 block break-all text-fg-muted">{link}</code>
            </div>
          ) : null}
          {invitations.data?.length ? (
            <div>
              <h3 className="text-xs font-medium tracking-wide text-fg-muted uppercase">
                {t('studio.team.pending')}
              </h3>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {invitations.data.map((invitation) => (
                  <li key={invitation.id} className="flex justify-between gap-2">
                    <span className="truncate">{invitation.email}</span>
                    <span className="text-fg-subtle">{t(`studio.role.${invitation.role}`)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Glass>
      ) : null}
    </section>
  );
}
