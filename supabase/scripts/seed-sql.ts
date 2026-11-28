import type { TenantBundle } from '@umbral/demo-content';

const JSON_TAG = '$json$';

function json(value: unknown): string {
  const text = JSON.stringify(value);
  if (text.includes(JSON_TAG)) throw new Error('Seed content cannot contain the dollar-quote tag');
  return `${JSON_TAG}${text}${JSON_TAG}::jsonb`;
}

function literal(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

export function buildSeedSql(bundles: TenantBundle[]): string {
  const lines: string[] = ['begin;', ''];

  for (const { tenant, products, avatars, tours } of bundles) {
    lines.push(`-- ${tenant.name}`);
    lines.push(
      `insert into public.tenants (id, slug, name, brand, default_locale, is_demo) values (${literal(tenant.id)}, ${literal(tenant.slug)}, ${literal(tenant.name)}, ${json(tenant.brand)}, ${literal(tenant.defaultLocale)}, true);`,
    );
    for (const product of products) {
      lines.push(
        `insert into public.products (id, tenant_id, sku, name, category, summary, specs, price_cents, currency, approved) values (${literal(product.id)}, ${literal(product.tenantId)}, ${literal(product.sku)}, ${json(product.name)}, ${literal(product.category)}, ${json(product.summary)}, ${json(product.specs)}, ${product.priceCents ?? 'null'}, ${literal(product.currency)}, ${String(product.approved)});`,
      );
    }
    for (const avatar of avatars) {
      const { id, tenantId, ...data } = avatar;
      lines.push(
        `insert into public.avatars (id, tenant_id, data) values (${literal(id)}, ${literal(tenantId)}, ${json(data)});`,
      );
    }
    for (const tour of tours) {
      const { id, tenantId, slug, ...draft } = tour;
      lines.push(
        `insert into public.tours (id, tenant_id, slug, draft) values (${literal(id)}, ${literal(tenantId)}, ${literal(slug)}, ${json(draft)});`,
      );
      lines.push(`select public.publish_tour(${literal(id)});`);
    }
    lines.push('');
  }

  lines.push('commit;', '');
  return lines.join('\n');
}
