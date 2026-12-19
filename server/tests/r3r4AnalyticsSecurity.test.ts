import { describe, it, expect, vi } from 'vitest';
import { requireRoles } from '../src/middleware/auth';
import { ROLES } from '../src/constants';

describe('R4 Role-Based Access Control (403 Enforcement)', () => {
  it('returns 403 when a student accesses teacher/admin routes', () => {
    const middleware = requireRoles(ROLES.STAFF, ROLES.ORG_ADMIN, ROLES.SUPER_ADMIN);
    const req: any = {
      user: { userId: 'u1', email: 'student@test.com', role: ROLES.STUDENT },
    };
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const res: any = { status, json };
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
      })
    );
  });

  it('allows staff, org_admin, and super_admin through teacher-protected routes', () => {
    const middleware = requireRoles(ROLES.STAFF, ROLES.ORG_ADMIN, ROLES.SUPER_ADMIN);

    for (const role of [ROLES.STAFF, ROLES.ORG_ADMIN, ROLES.SUPER_ADMIN]) {
      const req: any = { user: { userId: 'u2', email: 'staff@test.com', role } };
      const res: any = { status: vi.fn(() => ({ json: vi.fn() })), json: vi.fn() };
      const next = vi.fn();

      middleware(req, res, next);
      expect(next).toHaveBeenCalledTimes(1);
    }
  });
});
