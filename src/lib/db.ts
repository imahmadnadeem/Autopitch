import { Pool } from 'pg';

if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set in .env');
}

// Singleton Pool — survives Next.js hot reloads
// pg is listed in next.config.ts serverExternalPackages so Turbopack doesn't bundle it
const g = globalThis as any;
if (!g._pgPool) {
    g._pgPool = new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false },
        max: 5,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
    });
}

export const pool: Pool = g._pgPool;

export async function query(text: string, params?: any[]): Promise<any[]> {
    const res = await pool.query(text, params);
    return res.rows;
}
