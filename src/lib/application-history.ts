import { query } from './db';

export interface ApplicationRecord {
    id: string;
    url: string;
    company: string;
    jobTitle: string;
    appliedAt: string;
    status: 'applied' | 'skipped' | 'failed' | 'pending_review';
    pdfPath?: string;
    pdfUrl?: string;
    pagesNavigated?: number;
    notes?: string;
}

function normalizeUrl(url: string): string {
    try {
        const u = new URL(url);
        return `${u.hostname}${u.pathname}`.replace(/\/+$/, '').toLowerCase();
    } catch {
        return url.toLowerCase().replace(/\/+$/, '');
    }
}

export async function hasApplied(url: string): Promise<boolean> {
    const norm = normalizeUrl(url);
    const rows = await query(
        `SELECT 1 FROM applications WHERE url_norm = $1 AND status = 'applied' LIMIT 1`,
        [norm]
    );
    return rows.length > 0;
}

export async function recordApplication(
    record: Omit<ApplicationRecord, 'id' | 'appliedAt'>
): Promise<ApplicationRecord> {
    const norm = normalizeUrl(record.url);
    const id = `ap-${Date.now()}`;

    await query(
        `INSERT INTO applications
            (id, url, url_norm, company, job_title, status, pdf_path, pdf_url, pages_navigated, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (id) DO UPDATE SET
            status = EXCLUDED.status, pages_navigated = EXCLUDED.pages_navigated,
            notes = EXCLUDED.notes, applied_at = NOW()`,
        [id, record.url, norm, record.company || '', record.jobTitle || '',
            record.status, record.pdfPath || null, record.pdfUrl || null,
            record.pagesNavigated || 0, record.notes || null]
    );

    return { id, appliedAt: new Date().toISOString(), ...record };
}

export async function getHistory(status?: ApplicationRecord['status']): Promise<ApplicationRecord[]> {
    const rows = status
        ? await query(`SELECT * FROM applications WHERE status = $1 ORDER BY applied_at DESC`, [status])
        : await query(`SELECT * FROM applications ORDER BY applied_at DESC`);

    return rows.map((r: any) => ({
        id: r.id, url: r.url, company: r.company, jobTitle: r.job_title,
        appliedAt: r.applied_at, status: r.status,
        pdfPath: r.pdf_path, pdfUrl: r.pdf_url,
        pagesNavigated: r.pages_navigated, notes: r.notes,
    }));
}

export async function getStats(): Promise<Record<string, number>> {
    const rows = await query(`SELECT status, COUNT(*) as count FROM applications GROUP BY status`);
    const counts: Record<string, number> = { total: 0, applied: 0, skipped: 0, failed: 0, pending_review: 0 };
    rows.forEach((r: any) => {
        counts[r.status] = Number(r.count);
        counts.total += Number(r.count);
    });
    return counts;
}
