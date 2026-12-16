import { NextRequest, NextResponse } from 'next/server';
import { issueBotChallengeToken } from '@/lib/bot-protection';
import {
  attachRateLimitHeaders,
  checkMemoryRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkMemoryRateLimit(`bot_challenge:${ip}`, RATE_LIMIT_POLICIES.health);
  if (!rl.allowed) {
    return createRateLimitResponse(rl);
  }

  return attachRateLimitHeaders(
    NextResponse.json({
      ok: true,
      botToken: issueBotChallengeToken(),
    }),
    rl
  );
}
