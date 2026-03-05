/**
 * test-map-fields.js
 *
 * Verification script for the /api/map-fields endpoint.
 * Runs entirely against LOCAL MOCK DATA — no Parallel.ai credits consumed.
 *
 * Prerequisites:
 *   1. `npm run dev` is running (localhost:3000)
 *   2. No PARALLEL_API_KEY needed for mock mode
 *      (or set PARALLEL_USE_MOCK=true in .env.local)
 *
 * Run:
 *   node test-map-fields.js
 */

const TEST_URLS = [
    // A real Workday URL format (will be served from mock fixture in mock mode)
    'https://amazon.wd5.myworkdayjobs.com/en-US/External_Posting/job/Software-Engineer_123456',
    // A Greenhouse URL
    'https://boards.greenhouse.io/anthropic/jobs/4020305008',
    // A Workable URL
    'https://apply.workable.com/some-company/j/ABC123/',
];

async function testMapFields(url) {
    console.log(`\n${'─'.repeat(60)}`);
    console.log(`🔍 Testing: ${url}`);
    console.log('─'.repeat(60));

    const startTime = Date.now();

    const res = await fetch('http://localhost:3000/api/map-fields', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
    });

    const elapsed = Date.now() - startTime;
    const data = await res.json();

    if (!res.ok) {
        console.error(`❌ FAILED [${res.status}] in ${elapsed}ms`);
        console.error('Error:', data.error || data);
        return false;
    }

    // ── Assertions ─────────────────────────────────────────────
    const passed = [];
    const failed = [];

    // 1. Must return a non-empty schema
    if (data.schema && data.schema.length > 0) {
        passed.push(`✅ schema.length = ${data.schema.length} fields`);
    } else {
        failed.push(`❌ schema is empty or missing`);
    }

    // 2. Each field must have at minimum: fieldName, label, type
    const requiredKeys = ['fieldName', 'label', 'type'];
    const invalidFields = (data.schema || []).filter(f =>
        requiredKeys.some(k => !f[k])
    );
    if (invalidFields.length === 0) {
        passed.push(`✅ All fields have required keys (fieldName, label, type)`);
    } else {
        failed.push(`❌ ${invalidFields.length} fields are missing required keys: ${JSON.stringify(invalidFields[0])}`);
    }

    // 3. Source should be declared
    if (data.source) {
        passed.push(`✅ source = "${data.source}"`);
    } else {
        failed.push(`❌ source field is missing`);
    }

    // 4. isComplexATS should be boolean
    if (typeof data.isComplexATS === 'boolean') {
        passed.push(`✅ isComplexATS = ${data.isComplexATS}`);
    } else {
        failed.push(`❌ isComplexATS is not boolean: ${data.isComplexATS}`);
    }

    console.log(`⏱ Completed in ${elapsed}ms`);
    passed.forEach(p => console.log(p));
    failed.forEach(f => console.error(f));

    if (failed.length === 0) {
        console.log(`\n📋 Sample Schema (first 3 fields):`);
        console.log(JSON.stringify(data.schema.slice(0, 3), null, 2));
    }

    return failed.length === 0;
}

async function run() {
    console.log('╔══════════════════════════════════════════════════════════╗');
    console.log('║       AutoPitch — Form Field Mapper Verification         ║');
    console.log('║                 MOCK MODE (No API credits)               ║');
    console.log('╚══════════════════════════════════════════════════════════╝');

    // First check the server is reachable
    try {
        const health = await fetch('http://localhost:3000/api/map-fields');
        const healthData = await health.json();
        console.log(`\n✅ Server is up. Mock mode: ${healthData.mockMode}`);
    } catch (e) {
        console.error('\n❌ Cannot reach http://localhost:3000. Is `npm run dev` running?');
        process.exit(1);
    }

    let allPassed = true;
    for (const url of TEST_URLS) {
        const result = await testMapFields(url);
        if (!result) allPassed = false;
    }

    console.log(`\n${'═'.repeat(60)}`);
    if (allPassed) {
        console.log('🎉 ALL TESTS PASSED — Form mapper is working correctly!');
        console.log('💡 To use the live Parallel.ai API:');
        console.log('   1. Add PARALLEL_API_KEY=<your_key> to .env.local');
        console.log('   2. Remove PARALLEL_USE_MOCK=true (or leave unset)');
        console.log('   3. Use only for complex ATS URLs (Workday, Workable, iCIMS)');
    } else {
        console.log('⚠️  SOME TESTS FAILED — See errors above.');
        process.exit(1);
    }
}

run().catch(e => {
    console.error('Fatal error:', e.message);
    process.exit(1);
});
