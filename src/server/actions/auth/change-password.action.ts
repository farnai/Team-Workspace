import 'server-only';
import bcrypt from 'bcryptjs';
import { AuditAction } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/server/auth/session';
import { NotFoundError, ValidationError } from '@/server/http/errors';
import { changePasswordDto } from '@/server/dto/user.dto';
import { userRepository } from '@/server/repositories/user.repository';
import { auditRepository } from '@/server/repositories/audit.repository';

export async function changePasswordAction(input: unknown) {
  const authUser = await requireUser();
  const data = changePasswordDto.parse(input);

  const user = await userRepository.findByEmail(authUser.email.toLowerCase().trim());
  if (!user) {
    throw new NotFoundError('მომხმარებელი ვერ მოიძებნა');
  }

  const isCurrentValid = await bcrypt.compare(data.currentPassword, user.passwordHash);
  if (!isCurrentValid) {
    throw new ValidationError('მიმდინარე პაროლი არასწორია');
  }

  const newPasswordHash = await bcrypt.hash(data.newPassword, 10);

  await prisma.$transaction(async (tx) => {
    await userRepository.update(authUser.id, { passwordHash: newPasswordHash }, tx);

    await auditRepository.log(
      {
        actorId: authUser.id,
        action: AuditAction.USER_STATUS_CHANGED,
        entityType: 'USER',
        entityId: authUser.id,
        reason: 'მომხმარებლის მიერ საკუთარი პაროლის შეცვლა',
      },
      tx
    );
  });

  return { success: true };
}
