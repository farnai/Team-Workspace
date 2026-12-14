import { handle } from '@/server/http/route';
import { getUserActivityAction } from '@/server/actions/audit/get-user-activity.action';

export const GET = handle(async (req, ctx: { params: Promise<{ userId: string }> }) => {
  const { userId } = await ctx.params;
  const { searchParams } = new URL(req.url);

  return getUserActivityAction({
    userId,
    period: searchParams.get('period'),
    category: searchParams.get('category'),
    search: searchParams.get('search'),
    startDate: searchParams.get('startDate'),
    endDate: searchParams.get('endDate'),
  });
});
