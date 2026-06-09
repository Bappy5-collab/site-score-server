const { createClient } = require('@supabase/supabase-js');

// The backend connects with the service_role key. It bypasses Row Level
// Security, so all access control is handled by our own JWT middleware.
// NEVER expose SUPABASE_SERVICE_ROLE_KEY to the frontend.
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  // On Vercel a serverless function has no long-lived process — process.exit()
  // hard-crashes the invocation (FUNCTION_INVOCATION_FAILED) with no useful log.
  // Throw a descriptive error instead so the cause is visible in Vercel logs.
  throw new Error(
    'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Add them in your Vercel ' +
    'project → Settings → Environment Variables, then redeploy.'
  );
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

module.exports = supabase;
