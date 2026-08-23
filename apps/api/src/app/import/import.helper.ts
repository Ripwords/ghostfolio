/**
 * Decides whether an existing asset profile can be reused for an import
 * instead of being cloned under a generated symbol.
 *
 * An asset profile without an owner is global: every asset profile created by
 * a data provider, and every one created through the Admin Control panel, is
 * stored with a null `userId` and is shared across users. Only a profile
 * genuinely owned by a *different* user has to be cloned.
 */
export function canReuseAssetProfile({
  assetProfile,
  userId
}: {
  assetProfile?: { userId?: string | null };
  userId: string;
}): boolean {
  if (!assetProfile) {
    return false;
  }

  const ownerId = assetProfile.userId ?? null;

  return ownerId === null || ownerId === userId;
}
