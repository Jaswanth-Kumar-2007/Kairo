import { describe, expect, it } from 'vitest';
import { VaultItemSchema } from '../src/schemas';

const base = { id: 'v1', schemaVersion: 1, createdAt: 1, updatedAt: 1, rev: 0, deletedAt: null, lastWriterDeviceId: 'd', title: 'T', body: '', tags: [], courseId: null };
const file = { path: 'u1/a-b.pdf', name: 'b.pdf', mimeType: 'application/pdf', sizeBytes: 10 };

describe('VaultItemSchema', () => {
  it('accepts notes and files', () => {
    expect(VaultItemSchema.safeParse({ ...base, kind: 'note', file: null }).success).toBe(true);
    expect(VaultItemSchema.safeParse({ ...base, kind: 'file', file }).success).toBe(true);
  });
  it('rejects mismatched kind/file, bad types and oversize', () => {
    expect(VaultItemSchema.safeParse({ ...base, kind: 'note', file }).success).toBe(false);
    expect(VaultItemSchema.safeParse({ ...base, kind: 'file', file: null }).success).toBe(false);
    expect(VaultItemSchema.safeParse({ ...base, kind: 'file', file: { ...file, mimeType: 'application/zip' } }).success).toBe(false);
    expect(VaultItemSchema.safeParse({ ...base, kind: 'file', file: { ...file, sizeBytes: 13_000_000 } }).success).toBe(false);
    expect(VaultItemSchema.safeParse({ ...base, kind: 'note', file: null, title: '  ' }).success).toBe(false);
  });
});
