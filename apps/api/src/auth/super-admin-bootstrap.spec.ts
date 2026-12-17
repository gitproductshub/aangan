import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../config.js';
import type { DatabaseService } from '../database/database.service.js';
import { SuperAdminBootstrap } from './super-admin-bootstrap.js';

function setup(existingSuperAdmins: number, email: string | null) {
  const create = vi.fn().mockResolvedValue({ id: 'u1' });
  const createMany = vi.fn().mockResolvedValue({});
  const db = { user: { count: vi.fn().mockResolvedValue(existingSuperAdmins), create }, auditLog: { createMany } };
  const database = { run: vi.fn((_actor: unknown, fn: (d: typeof db) => unknown) => fn(db)) } as unknown as DatabaseService;
  const boot = new SuperAdminBootstrap({ superAdminEmail: email } as AppConfig, database);
  return { boot, create, createMany };
}

describe('First Super Admin', () => {
  it('is made once from SUPER_ADMIN_EMAIL, active, with an audit entry', async () => {
    const { boot, create, createMany } = setup(0, 'owner@example.com');
    await boot.onApplicationBootstrap();
    expect(create.mock.calls[0]![0].data).toMatchObject({ role: 'SUPER_ADMIN', status: 'ACTIVE', email: 'owner@example.com' });
    expect(createMany).toHaveBeenCalledOnce();
  });
  it('is never made when a Super Admin exists, or when no email is set', async () => {
    const a = setup(1, 'owner@example.com');
    await a.boot.onApplicationBootstrap();
    expect(a.create).not.toHaveBeenCalled();
    const b = setup(0, null);
    await b.boot.onApplicationBootstrap();
    expect(b.create).not.toHaveBeenCalled();
  });
  it('a database error never stops the server', async () => {
    const database = { run: vi.fn().mockRejectedValue(new Error('duplicate')) } as unknown as DatabaseService;
    await expect(new SuperAdminBootstrap({ superAdminEmail: 'o@example.com' } as AppConfig, database).onApplicationBootstrap()).resolves.toBeUndefined();
  });
});
