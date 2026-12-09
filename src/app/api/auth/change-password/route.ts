import { handle } from '@/server/http/route';
import { changePasswordAction } from '@/server/actions/auth/change-password.action';

export const POST = handle(async (req) => {
  const body = await req.json();
  return changePasswordAction(body);
});
