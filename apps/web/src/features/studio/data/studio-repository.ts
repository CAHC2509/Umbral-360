import type { Avatar, Product, Role, Tenant, Tour, TourDocument } from '@umbral/schema';
import type { UsageRecord } from './usage';

export type Membership = { tenant: Tenant; role: Role };

export type StudioSession = {
  userId: string;
  email: string;
  displayName: string;
  memberships: Membership[];
};

export type TourSummary = {
  tour: Tour;
  publishedVersion: number | null;
  updatedAt: string;
};

export type VersionSummary = { version: number; publishedAt: string; isLive: boolean };

export type Member = { userId: string; email: string; role: Role };

export type Invitation = {
  id: string;
  email: string;
  role: Role;
  token: string;
  createdAt: string;
};

export class PermissionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermissionError';
  }
}

export type StudioRepository = {
  readonly mode: 'local' | 'supabase';
  getSession(): Promise<StudioSession | null>;
  signInDemo(): Promise<StudioSession>;
  signInWithEmail?(email: string): Promise<void>;
  signOut(): Promise<void>;
  listTours(tenantId: string): Promise<TourSummary[]>;
  getTour(tenantId: string, tourId: string): Promise<TourSummary | null>;
  saveTour(tour: Tour): Promise<void>;
  createTour(tenantId: string, slug: string, title: Tour['title']): Promise<Tour>;
  listProducts(tenantId: string): Promise<Product[]>;
  saveProduct(product: Product): Promise<void>;
  deleteProduct(tenantId: string, productId: string): Promise<void>;
  listAvatars(tenantId: string): Promise<Avatar[]>;
  saveAvatar(avatar: Avatar): Promise<void>;
  publish(tenantId: string, tourId: string): Promise<number>;
  listVersions(tenantId: string, tourId: string): Promise<VersionSummary[]>;
  rollback(tenantId: string, tourId: string, version: number): Promise<void>;
  getPublished(tenantSlug: string, tourSlug: string): Promise<TourDocument | null>;
  listMembers(tenantId: string): Promise<Member[]>;
  listInvitations(tenantId: string): Promise<Invitation[]>;
  invite(tenantId: string, email: string, role: Role): Promise<Invitation>;
  removeMember(tenantId: string, userId: string): Promise<void>;
  listUsage(tenantId: string): Promise<UsageRecord[]>;
  recordUsage(entry: Omit<UsageRecord, 'sample'>): Promise<void>;
  saveTiles(folder: string, files: Map<string, Blob>): Promise<string>;
  resetDemo(): Promise<void>;
};
