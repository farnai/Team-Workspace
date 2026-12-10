import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, destroySession } from '@/server/auth/session';

export async function POST() {
  const user = await getCurrentUser();
  if (user) {
    await prisma.user.update({
      where: { id: user.id },
      data: { lastSeenAt: null },
    }).catch(() => {});
  }
  await destroySession();
  return NextResponse.json({ success: true });
}
