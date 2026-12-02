export function profilePhotoPath(profileId: string, photoId: string): string {
  return `${profileId}/${photoId}.jpg`;
}

export function isProfilePhotoPath(profileId: string, path: string): boolean {
  const prefix = `${profileId}/`;
  if (!path.startsWith(prefix)) return false;

  const rest = path.slice(prefix.length);
  if (!rest || rest.includes('/') || rest.includes('\\')) return false;

  return rest.endsWith('.jpg');
}
