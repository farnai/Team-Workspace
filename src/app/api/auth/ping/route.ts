import { handle } from '@/server/http/route';
import { pingPresenceAction } from '@/server/actions/auth/ping-presence.action';

export const POST = handle(async () => {
  return pingPresenceAction();
});
