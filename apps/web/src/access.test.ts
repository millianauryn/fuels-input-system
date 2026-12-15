import { describe, expect, it } from 'bun:test';
import { canAccessPath, canSeeMenu } from './access';

describe('observer access', () => {
  it('only allows the summary and BBM history routes', () => {
    expect(canAccessPath('observer', '/')).toBe(true);
    expect(canAccessPath('observer', '/refuels')).toBe(true);
    for (const path of ['/vehicles', '/users', '/audit/profile', '/audit/transactions', '/settings']) {
      expect(canAccessPath('observer', path)).toBe(false);
    }
  });

  it('does not restrict superadmin or driver paths here', () => {
    expect(canAccessPath('superadmin', '/users')).toBe(true);
    expect(canAccessPath(undefined, '/vehicles')).toBe(true);
  });

  it('menu visibility follows the same rule', () => {
    expect(canSeeMenu('observer', '/')).toBe(true);
    expect(canSeeMenu('observer', '/users')).toBe(false);
    expect(canSeeMenu('superadmin', '/users')).toBe(true);
  });
});
