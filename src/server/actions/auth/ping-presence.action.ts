import 'server-only';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/server/auth/session';

export async function pingPresenceAction() {
  const user = await requireUser();
  const now = new Date();
  await prisma.user.update({
    where: { id: user.id },
    data: { lastSeenAt: now },
  });
  return { ok: true, lastSeenAt: now.toISOString() };
}
