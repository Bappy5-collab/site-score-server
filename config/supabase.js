const { createClient } = require('@supabase/supabase-js');

// The backend connects with the service_role key. It bypasses Row Level
// Security, so all access control is handled by our own JWT middleware.
// NEVER expose SUPABASE_SERVICE_ROLE_KEY to the frontend.
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error(
    'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.'
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

module.exports = supabase;
