export function getDashboardPathForRole(role?: string | null): string {
  if (role === 'parent') return '/parent';
  if (role === 'super_admin') return '/admin';
  return '/tutor';
}
