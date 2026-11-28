import { formatPrice } from '@umbral/ai';
import type { Product, ProductSpec } from '@umbral/schema';
import { localize, productSchema, roleAtLeast } from '@umbral/schema';
import { Badge, Button, Field, Glass, IconButton, Input, Tags, Textarea, cn } from '@umbral/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../../i18n/use-locale';
import { useStudioRepository } from '../data/repository-context';
import type { Membership } from '../data/studio-repository';

function emptyProduct(tenantId: string): Product {
  return {
    id: `p-${crypto.randomUUID().slice(0, 8)}`,
    tenantId,
    sku: '',
    name: { es: '', en: '' },
    category: 'general',
    summary: { es: '', en: '' },
    specs: [],
    priceCents: null,
    currency: 'USD',
    approved: false,
  };
}

function specText(spec: ProductSpec, locale: 'es' | 'en'): string {
  return typeof spec.value === 'object' ? spec.value[locale] : String(spec.value);
}

export function CatalogPanel({ membership }: { membership: Membership }): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const repository = useStudioRepository();
  const tenantId = membership.tenant.id;
  const products = useQuery({
    queryKey: ['products', tenantId],
    queryFn: () => repository.listProducts(tenantId),
  });
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Product | null>(null);
  const canEdit = roleAtLeast(membership.role, 'editor');

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (products.data ?? []).filter(
      (product) =>
        !term ||
        `${product.name.es} ${product.name.en} ${product.sku}`.toLowerCase().includes(term),
    );
  }, [products.data, query]);

  return (
    <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">{t('studio.catalog.search')}</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
              }}
              placeholder={t('studio.catalog.search')}
              className="pl-9"
            />
          </label>
          {canEdit ? (
            <Button
              variant="primary"
              icon={<Plus />}
              onClick={() => {
                setEditing(emptyProduct(tenantId));
              }}
            >
              {t('studio.catalog.add')}
            </Button>
          ) : null}
        </div>
        <p className="mt-2 text-xs text-fg-subtle">{t('studio.catalog.approvedHelp')}</p>
        <ul className="mt-4 divide-y divide-line overflow-hidden rounded-[var(--radius-panel)] border border-line">
          {filtered.length === 0 ? (
            <li className="p-6 text-center text-sm text-fg-muted">{t('studio.catalog.empty')}</li>
          ) : null}
          {filtered.map((product) => (
            <li key={product.id}>
              <button
                type="button"
                onClick={() => {
                  setEditing(structuredClone(product));
                }}
                className={cn(
                  'flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-white/5',
                  editing?.id === product.id && 'bg-accent-soft',
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {localize(product.name, locale) || product.sku}
                  </span>
                  <Tags variant="data" items={[product.sku, product.category]} className="mt-1" />
                </span>
                <span className="font-mono text-sm text-fg-muted">
                  {formatPrice(product, locale) ?? '—'}
                </span>
                <Badge tone={product.approved ? 'success' : 'warning'}>
                  {product.approved ? t('studio.catalog.approved') : t('studio.catalog.pending')}
                </Badge>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {editing ? (
        <ProductForm
          key={editing.id}
          product={editing}
          readOnly={!canEdit}
          onClose={() => {
            setEditing(null);
          }}
        />
      ) : null}
    </section>
  );
}

function ProductForm({
  product: initial,
  readOnly,
  onClose,
}: {
  product: Product;
  readOnly: boolean;
  onClose: () => void;
}): ReactNode {
  const { t } = useTranslation();
  const repository = useStudioRepository();
  const queryClient = useQueryClient();
  const [product, setProduct] = useState(initial);
  const [notice, setNotice] = useState<string | null>(null);
  const validation = productSchema.safeParse(product);
  const patch = (changes: Partial<Product>): void => {
    setProduct((current) => ({ ...current, ...changes }));
    setNotice(null);
  };

  const save = useMutation({
    mutationFn: () => repository.saveProduct(productSchema.parse(product)),
    onSuccess: async () => {
      setNotice(t('studio.catalog.saved'));
      await queryClient.invalidateQueries({ queryKey: ['products', product.tenantId] });
    },
  });
  const remove = useMutation({
    mutationFn: () => repository.deleteProduct(product.tenantId, product.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['products', product.tenantId] });
      onClose();
    },
  });

  const updateSpec = (
    index: number,
    changes: Partial<ProductSpec> & { valueEs?: string; valueEn?: string },
  ): void => {
    const specs = product.specs.map((spec, position) => {
      if (position !== index) return spec;
      const { valueEs, valueEn, ...rest } = changes;
      const current =
        typeof spec.value === 'object'
          ? spec.value
          : { es: String(spec.value), en: String(spec.value) };
      const value =
        valueEs !== undefined || valueEn !== undefined
          ? { es: valueEs ?? current.es, en: valueEn ?? current.en }
          : spec.value;
      return { ...spec, ...rest, value };
    });
    patch({ specs });
  };

  return (
    <Glass strong className="flex flex-col gap-4 self-start p-5 lg:sticky lg:top-4">
      <fieldset disabled={readOnly} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('studio.catalog.nameEs')}>
            {(id) => (
              <Input
                id={id}
                value={product.name.es}
                onChange={(event) => {
                  patch({ name: { ...product.name, es: event.target.value } });
                }}
              />
            )}
          </Field>
          <Field label={t('studio.catalog.nameEn')}>
            {(id) => (
              <Input
                id={id}
                value={product.name.en}
                onChange={(event) => {
                  patch({ name: { ...product.name, en: event.target.value } });
                }}
              />
            )}
          </Field>
          <Field label={t('studio.catalog.sku')}>
            {(id) => (
              <Input
                id={id}
                value={product.sku}
                className="font-mono"
                onChange={(event) => {
                  patch({ sku: event.target.value });
                }}
              />
            )}
          </Field>
          <Field label={t('studio.catalog.category')}>
            {(id) => (
              <Input
                id={id}
                value={product.category}
                onChange={(event) => {
                  patch({ category: event.target.value });
                }}
              />
            )}
          </Field>
          <Field label={t('studio.catalog.price')} hint={t('studio.catalog.pricePlaceholder')}>
            {(id, describedBy) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                inputMode="decimal"
                value={product.priceCents === null ? '' : String(product.priceCents / 100)}
                onChange={(event) => {
                  const raw = event.target.value.replace(',', '.');
                  const value = Number.parseFloat(raw);
                  patch({
                    priceCents:
                      raw.trim() === '' || Number.isNaN(value) ? null : Math.round(value * 100),
                  });
                }}
              />
            )}
          </Field>
          <Field label={t('studio.catalog.currency')}>
            {(id) => (
              <Input
                id={id}
                value={product.currency}
                maxLength={3}
                className="font-mono uppercase"
                onChange={(event) => {
                  patch({ currency: event.target.value.toUpperCase() });
                }}
              />
            )}
          </Field>
        </div>
        <Field label={t('studio.catalog.summaryEs')}>
          {(id) => (
            <Textarea
              id={id}
              value={product.summary.es}
              onChange={(event) => {
                patch({ summary: { ...product.summary, es: event.target.value } });
              }}
            />
          )}
        </Field>
        <Field label={t('studio.catalog.summaryEn')}>
          {(id) => (
            <Textarea
              id={id}
              value={product.summary.en}
              onChange={(event) => {
                patch({ summary: { ...product.summary, en: event.target.value } });
              }}
            />
          )}
        </Field>

        <div>
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium tracking-wide text-fg-muted uppercase">
              {t('studio.catalog.specs')}
            </h3>
            <Button
              size="sm"
              variant="ghost"
              icon={<Plus />}
              onClick={() => {
                patch({
                  specs: [
                    ...product.specs,
                    {
                      key: `attr_${product.specs.length + 1}`,
                      label: { es: '', en: '' },
                      value: { es: '', en: '' },
                    },
                  ],
                });
              }}
            >
              {t('studio.catalog.addSpec')}
            </Button>
          </div>
          <p className="text-xs text-fg-subtle">{t('studio.catalog.missingHint')}</p>
          <ul className="mt-2 flex flex-col gap-2">
            {product.specs.map((spec, index) => (
              <li
                key={`${spec.key}-${String(index)}`}
                className="grid grid-cols-[1fr_1fr_1fr_1fr_64px_auto] items-center gap-1.5"
              >
                <Input
                  aria-label={t('studio.catalog.specLabelEs')}
                  placeholder={t('studio.catalog.specLabelEs')}
                  value={spec.label.es}
                  className="h-8 text-xs"
                  onChange={(event) => {
                    updateSpec(index, { label: { ...spec.label, es: event.target.value } });
                  }}
                />
                <Input
                  aria-label={t('studio.catalog.specLabelEn')}
                  placeholder={t('studio.catalog.specLabelEn')}
                  value={spec.label.en}
                  className="h-8 text-xs"
                  onChange={(event) => {
                    updateSpec(index, { label: { ...spec.label, en: event.target.value } });
                  }}
                />
                <Input
                  aria-label={t('studio.catalog.specValueEs')}
                  placeholder={t('studio.catalog.specValueEs')}
                  value={specText(spec, 'es')}
                  className="h-8 text-xs"
                  onChange={(event) => {
                    updateSpec(index, { valueEs: event.target.value });
                  }}
                />
                <Input
                  aria-label={t('studio.catalog.specValueEn')}
                  placeholder={t('studio.catalog.specValueEn')}
                  value={specText(spec, 'en')}
                  className="h-8 text-xs"
                  onChange={(event) => {
                    updateSpec(index, { valueEn: event.target.value });
                  }}
                />
                <Input
                  aria-label={t('studio.catalog.specUnit')}
                  placeholder={t('studio.catalog.specUnit')}
                  value={spec.unit ?? ''}
                  className="h-8 text-xs"
                  onChange={(event) => {
                    const { unit: _unit, ...rest } = spec;
                    const specs = [...product.specs];
                    specs[index] = event.target.value
                      ? { ...rest, unit: event.target.value }
                      : rest;
                    patch({ specs });
                  }}
                />
                <IconButton
                  label={t('studio.catalog.delete')}
                  size="sm"
                  onClick={() => {
                    patch({ specs: product.specs.filter((_, position) => position !== index) });
                  }}
                >
                  <Trash2 />
                </IconButton>
              </li>
            ))}
          </ul>
        </div>

        <label className="flex items-center gap-3 rounded-[var(--radius-control)] border border-line p-3">
          <input
            type="checkbox"
            checked={product.approved}
            onChange={(event) => {
              patch({ approved: event.target.checked });
            }}
            className="size-4 accent-[var(--color-accent)]"
          />
          <span className="text-sm">
            {t('studio.catalog.approved')}
            <span className="block text-xs text-fg-subtle">{t('studio.catalog.approvedHelp')}</span>
          </span>
        </label>
      </fieldset>

      {validation.success ? null : (
        <p className="text-xs text-warning">
          {validation.error.issues[0]?.path.join('.')}: {validation.error.issues[0]?.message}
        </p>
      )}
      {save.error || remove.error ? (
        <p className="text-sm text-danger">{t('studio.errors.permission')}</p>
      ) : null}
      {notice ? (
        <p className="text-sm text-success motion-rise" role="status">
          {notice}
        </p>
      ) : null}
      {!readOnly ? (
        <div className="flex justify-between gap-2">
          <Button
            variant="danger"
            size="sm"
            icon={<Trash2 />}
            onClick={() => {
              remove.mutate();
            }}
          >
            {t('studio.catalog.delete')}
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              {t('common.close')}
            </Button>
            <Button
              variant="primary"
              disabled={!validation.success || save.isPending}
              onClick={() => {
                save.mutate();
              }}
            >
              {t('studio.catalog.save')}
            </Button>
          </div>
        </div>
      ) : null}
    </Glass>
  );
}
