import { DataSource } from '@prisma/client';

import { canReuseAssetProfile } from './import.helper';

function createAssetProfile(userId: string | null) {
  return {
    userId,
    dataSource: DataSource.YAHOO,
    symbol: 'VTI'
  };
}

describe('canReuseAssetProfile', () => {
  const userId = 'ff1f5d0e-9d0f-4d1f-8f6d-3b1a2c4d5e6f';
  const otherUserId = '0a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d';

  it('reuses a global asset profile that is not owned by any user', () => {
    // Asset profiles created by data providers, and those created through the
    // Admin Control panel, are stored with userId null and are shared
    expect(
      canReuseAssetProfile({ userId, assetProfile: createAssetProfile(null) })
    ).toBe(true);
  });

  it('reuses an asset profile owned by the importing user', () => {
    expect(
      canReuseAssetProfile({ userId, assetProfile: createAssetProfile(userId) })
    ).toBe(true);
  });

  it('does not reuse an asset profile owned by a different user', () => {
    expect(
      canReuseAssetProfile({
        userId,
        assetProfile: createAssetProfile(otherUserId)
      })
    ).toBe(false);
  });

  it('does not reuse when there is no existing asset profile', () => {
    expect(canReuseAssetProfile({ userId, assetProfile: undefined })).toBe(
      false
    );
  });
});
