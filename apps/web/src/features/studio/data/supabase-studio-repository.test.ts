import { buildTourDocument, casaLumenTenant, demoTenants } from '@umbral/demo-content';
import { describe, expect, it } from 'vitest';
import {
  productToRow,
  rowToProduct,
  rowToTenant,
  rowToTour,
  rowToUsage,
  tourToDraft,
} from './supabase-studio-repository';

const bundle = demoTenants[0];
if (!bundle) throw new Error('missing demo bundle');
const tour = bundle.tours[0];
if (!tour) throw new Error('missing demo tour');

describe('supabase row mapping', () => {
  it('round-trips a tour through the draft column', () => {
    const draft = tourToDraft(tour);
    expect(draft).not.toHaveProperty('id');
    expect(draft).not.toHaveProperty('tenantId');
    const row = {
      id: tour.id,
      tenant_id: tour.tenantId,
      slug: tour.slug,
      draft,
      published_version: 1,
      updated_at: '2026-11-28T00:00:00Z',
    };
    expect(rowToTour(row)).toEqual(tour);
  });

  it('round-trips products including empty prices', () => {
    for (const product of bundle.products)
      expect(rowToProduct(productToRow(product))).toEqual(product);
  });

  it('maps tenants and validates the brand', () => {
    const row = {
      id: casaLumenTenant.id,
      slug: casaLumenTenant.slug,
      name: casaLumenTenant.name,
      brand: casaLumenTenant.brand,
      default_locale: 'es',
    };
    expect(rowToTenant(row)).toEqual(casaLumenTenant);
    expect(() => rowToTenant({ ...row, brand: { accent: 'blue' } })).toThrow();
  });

  it('converts numeric strings from Postgres into usage numbers', () => {
    const usage = rowToUsage({
      tenant_id: 't',
      created_at: '2026-11-28T00:00:00Z',
      provider: 'groq',
      model: 'm',
      input_units: 10,
      output_units: 2,
      latency_ms: 900,
      first_token_ms: null,
      cost_usd: '0.000120',
      missing_info: false,
    });
    expect(usage.costUsd).toBeCloseTo(0.00012);
    expect(usage.firstTokenMs).toBe(900);
  });

  it('matches what the SQL publisher would embed for the same tour', () => {
    const doc = buildTourDocument(bundle, tour, 1, '2026-11-28T00:00:00.000Z');
    expect(
      rowToTour({
        id: tour.id,
        tenant_id: tour.tenantId,
        slug: tour.slug,
        draft: tourToDraft(tour),
        published_version: 1,
        updated_at: '',
      }),
    ).toEqual(doc.tour);
  });
});
