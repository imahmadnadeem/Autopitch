import { NextResponse } from 'next/server';
import { getHistory, getStats } from '@/lib/application-history';

/**
 * GET /api/history
 * Returns application history and summary stats.
 * ?status=applied|skipped|failed|pending_review  (optional filter)
 */
export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') as any;

    const [records, stats] = await Promise.all([
        getHistory(status || undefined),
        getStats(),
    ]);

    return NextResponse.json({ stats, records });
}
