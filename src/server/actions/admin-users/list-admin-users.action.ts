import 'server-only';
import { requireAdmin } from '@/server/auth/session';
import { userRepository } from '@/server/repositories/user.repository';

export async function listAdminUsersAction() {
  await requireAdmin();
  const users = await userRepository.findAllAdminUsers();
  const now = Date.now();
  return users.map((u) => ({
    ...u,
    isOnline: Boolean(
      u.lastSeenAt && now - new Date(u.lastSeenAt).getTime() <= 2 * 60 * 1000
    ),
  }));
}

