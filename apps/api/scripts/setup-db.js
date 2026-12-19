/**
 * KrishiHub Database Setup
 * Uses Supabase Management API (requires personal access token)
 * OR falls back to running SQL via Supabase's pg connection
 * 
 * Run: node apps/api/scripts/setup-db.js
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env') });
const https = require('https');
const fs = require('fs');
const path = require('path');

const PROJECT_REF = process.env.SUPABASE_URL?.match(/https:\/\/([^.]+)/)?.[1];
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
const DB_DIR = path.resolve(__dirname, '../../../database');

function httpsPost(hostname, path, headers, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const options = {
      hostname, path, method: 'POST',
      headers: { ...headers, 'Content-Length': Buffer.byteLength(data) },
    };
    const req = https.request(options, res => {
      let txt = '';
      res.on('data', d => txt += d);
      res.on('end', () => resolve({ status: res.statusCode, body: txt }));
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function runSQLViaRPC(sql) {
  const lines = sql.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  const stmts = lines.split(';').map(s => s.trim()).filter(s => s.length > 5);
  
  let ok = 0, skip = 0, fail = 0;
  const failedStmts = [];

  for (const stmt of stmts) {
    const r = await httpsPost(
      `${PROJECT_REF}.supabase.co`,
      '/rest/v1/rpc/exec_migration',
      {
        'apikey': SERVICE_KEY,
        'Authorization': `Bearer ${SERVICE_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=minimal',
      },
      { sql_statement: stmt + ';' }
    );
    
    if (r.status === 200 || r.status === 204) { ok++; }
    else if (r.body?.includes('already exists') || r.body?.includes('duplicate')) { skip++; }
    else { fail++; failedStmts.push({ stmt: stmt.slice(0, 60), err: r.body?.slice(0, 100) }); }
  }
  return { ok, skip, fail, failedStmts };
}

const MIGRATION_FILES = [
  'CLEAN_SCHEMA.sql',
  'phase3-farmers.sql',
  'phase4-scheduling.sql', 
  'phase5-green-marketplace.sql',
  'phase6-ai-research.sql',
  'phase7-green-credits-v2.sql',
  'phase8-drivers-complaints-reviews.sql',
];

async function main() {
  console.log('\n🗄️  KrishiHub Database Setup');
  console.log(`  Project: ${PROJECT_REF}\n`);

  // Step 1: Try to call exec_migration — if it fails, function doesn't exist
  const testR = await httpsPost(
    `${PROJECT_REF}.supabase.co`,
    '/rest/v1/rpc/exec_migration',
    {
      'apikey': SERVICE_KEY,
      'Authorization': `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
    },
    { sql_statement: 'SELECT 1;' }
  );

  if (testR.status !== 200 && testR.status !== 204) {
    console.log('⚠️  exec_migration helper function not found in your database.');
    console.log('\n📋 ONE-TIME SETUP REQUIRED:');
    console.log('   Open: https://supabase.com/dashboard/project/' + PROJECT_REF + '/sql/new');
    console.log('   Paste and run the following SQL:\n');
    console.log('─'.repeat(60));
    console.log(`CREATE OR REPLACE FUNCTION exec_migration(sql_statement TEXT)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  EXECUTE sql_statement;
EXCEPTION
  WHEN duplicate_table THEN NULL;
  WHEN duplicate_object THEN NULL;
  WHEN others THEN
    RAISE NOTICE 'exec_migration warning: %', SQLERRM;
END;
$$;`);
    console.log('─'.repeat(60));
    console.log('\n   After running that SQL, re-run: node apps/api/scripts/setup-db.js\n');
    process.exit(0);
  }

  console.log('✅ exec_migration function available\n');

  // Step 2: Run all migration files
  for (const file of MIGRATION_FILES) {
    const filePath = path.join(DB_DIR, file);
    if (!fs.existsSync(filePath)) { console.log(`  ⏭  ${file} not found`); continue; }
    
    process.stdout.write(`  📋 ${file}… `);
    const sql = fs.readFileSync(filePath, 'utf8');
    const result = await runSQLViaRPC(sql);
    console.log(`✅ ${result.ok} OK  ⏭ ${result.skip} skipped  ❌ ${result.fail} failed`);
    if (result.failedStmts.length > 0) {
      result.failedStmts.slice(0, 2).forEach(f => console.log(`    ⚠️  ${f.stmt}… → ${f.err}`));
    }
  }

  console.log('\n✅ Migrations done! Now running seed…\n');
  
  // Step 3: Run seed
  require('./seed-complete.js');
}

main().catch(err => { console.error('Setup failed:', err.message); process.exit(1); });
