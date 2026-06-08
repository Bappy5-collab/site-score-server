const cron = require('node-cron');
const supabase = require('../config/supabase');
const { runOne } = require('../controllers/automationController');

let appRef = null;

function startAutomationCron(app) {
  appRef = app;
  cron.schedule('* * * * *', async () => {
    if (!appRef) return;
    try {
      const { data: due, error } = await supabase
        .from('automations')
        .select('_id')
        .eq('enabled', true)
        .lte('nextRunAt', new Date().toISOString());
      if (error) throw error;
      for (const a of due || []) {
        await runOne(a._id, appRef);
      }
    } catch (err) {
      console.error('Automation cron error:', err);
    }
  });
  console.log('Automation cron started (every minute)');
}

module.exports = { startAutomationCron };
