const nodemailer = require('nodemailer');

// Resolve SMTP credentials. Gmail app passwords are shown as 4 groups of 4
// characters separated by spaces — users often paste them with the spaces,
// which breaks auth, so we strip whitespace defensively.
const getCredentials = () => {
  const user = (process.env.SMTP_USER || process.env.EMAIL_USER || '').trim();
  const rawPass = process.env.SMTP_PASS || process.env.EMAIL_PASSWORD || '';
  const pass = rawPass.replace(/\s+/g, '');
  return { user, pass };
};

// True only when real (non-placeholder) credentials are configured.
const credentialsConfigured = () => {
  const { user, pass } = getCredentials();
  if (!user || !pass) return false;
  // Reject the placeholder values shipped in .env.example
  if (/your-email@|your-app-password|changeme|example@/i.test(`${user} ${pass}`)) return false;
  return true;
};

// Create transporter (null when credentials are missing/placeholder).
const createTransporter = () => {
  if (!credentialsConfigured()) return null;
  const { user, pass } = getCredentials();
  const port = Number(process.env.SMTP_PORT) || 587;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure: port === 465, // true for 465 (SSL), false for 587 (STARTTLS)
    auth: { user, pass },
  });
};

// Send invitation email
const sendInvitationEmail = async (email, teamName, inviteToken, inviterName) => {
  try {
    const transporter = createTransporter();

    // If transporter is null, credentials are not configured
    if (!transporter) {
      console.warn(`Email not sent to ${email}. SMTP credentials are missing or still set to placeholders.`);
      console.warn(`Set SMTP_USER and SMTP_PASS (Gmail App Password) in server/.env. Invite token for ${email}: ${inviteToken}`);
      return {
        success: false,
        message: 'Email is not configured on the server (SMTP_USER / SMTP_PASS). Share the token manually for now.',
        token: inviteToken,
      };
    }

    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    const inviteLink = `${frontendUrl}/team?token=${inviteToken}`;

    const mailOptions = {
      from: `"SiteScore AI" <${process.env.SMTP_USER || process.env.EMAIL_USER}>`,
      to: email,
      subject: `You've been invited to join ${teamName} on SiteScore AI`,
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Team Invitation</title>
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
              line-height: 1.6;
              color: #333;
              max-width: 600px;
              margin: 0 auto;
              padding: 20px;
              background-color: #f4f4f4;
            }
            .container {
              background-color: #ffffff;
              border-radius: 12px;
              padding: 40px;
              box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
            }
            .header {
              text-align: center;
              margin-bottom: 30px;
            }
            .logo {
              font-size: 28px;
              font-weight: 700;
              background: linear-gradient(135deg, #F97316 0%, #EA580C 100%);
              -webkit-background-clip: text;
              -webkit-text-fill-color: transparent;
              background-clip: text;
              margin-bottom: 10px;
            }
            .content {
              margin-bottom: 30px;
            }
            .button {
              display: inline-block;
              padding: 14px 32px;
              background: linear-gradient(135deg, #F97316 0%, #EA580C 100%);
              color: #ffffff;
              text-decoration: none;
              border-radius: 8px;
              font-weight: 600;
              text-align: center;
              margin: 20px 0;
            }
            .button:hover {
              opacity: 0.9;
            }
            .footer {
              margin-top: 30px;
              padding-top: 20px;
              border-top: 1px solid #e0e0e0;
              text-align: center;
              color: #666;
              font-size: 14px;
            }
            .token-box {
              background-color: #f8f9fa;
              border: 1px solid #e0e0e0;
              border-radius: 8px;
              padding: 15px;
              margin: 20px 0;
              word-break: break-all;
              font-family: monospace;
              font-size: 12px;
              color: #666;
            }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <div class="logo">SiteScore AI</div>
            </div>
            <div class="content">
              <h2 style="color: #333; margin-bottom: 20px;">You've been invited!</h2>
              <p style="color: #666; font-size: 16px;">
                <strong>${inviterName}</strong> has invited you to join the team <strong>"${teamName}"</strong> on SiteScore AI.
              </p>
              <p style="color: #666; font-size: 16px;">
                Click the button below to accept the invitation and start collaborating with your team.
              </p>
              <div style="text-align: center;">
                <a href="${inviteLink}" class="button">Accept Invitation</a>
              </div>
              <p style="color: #666; font-size: 14px; margin-top: 20px;">
                Or copy and paste this link into your browser:
              </p>
              <div class="token-box">
                ${inviteLink}
              </div>
              <p style="color: #666; font-size: 14px;">
                If you prefer to use the invite token manually, use this token:
              </p>
              <div class="token-box">
                ${inviteToken}
              </div>
              <p style="color: #999; font-size: 12px; margin-top: 20px;">
                This invitation will expire in 7 days. If you didn't request this invitation, you can safely ignore this email.
              </p>
            </div>
            <div class="footer">
              <p>© ${new Date().getFullYear()} SiteScore AI. All rights reserved.</p>
              <p style="margin-top: 10px;">
                <a href="${frontendUrl}" style="color: #F97316; text-decoration: none;">Visit SiteScore AI</a>
              </p>
            </div>
          </div>
        </body>
        </html>
      `,
      text: `
        You've been invited to join ${teamName} on SiteScore AI!
        
        ${inviterName} has invited you to join their team.
        
        Accept the invitation by clicking this link:
        ${inviteLink}
        
        Or use this invite token: ${inviteToken}
        
        This invitation will expire in 7 days.
      `,
    };

    const info = await transporter.sendMail(mailOptions);
    console.log('Invitation email sent:', info.messageId);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    // Don't throw — return a clear reason so the caller can show it and still
    // surface the invite token for manual sharing.
    console.error('Error sending invitation email:', error.message);
    return {
      success: false,
      message: `Email could not be sent: ${error.message}`,
      token: inviteToken,
    };
  }
};

// Send a branded welcome / account-confirmation email when a user signs up.
const sendWelcomeEmail = async (email, name) => {
  try {
    const transporter = createTransporter();

    if (!transporter) {
      console.warn(`Welcome email not sent to ${email}. SMTP credentials are missing or still set to placeholders.`);
      return {
        success: false,
        message: 'Email is not configured on the server (SMTP_USER / SMTP_PASS).',
      };
    }

    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    const dashboardLink = `${frontendUrl}/onboarding`;
    const firstName = (name || 'there').split(' ')[0];

    const mailOptions = {
      from: `"SiteScore AI" <${process.env.SMTP_USER || process.env.EMAIL_USER}>`,
      to: email,
      subject: 'Welcome to SiteScore AI — your account is confirmed 🎉',
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Welcome to SiteScore AI</title>
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
              line-height: 1.6;
              color: #333;
              max-width: 600px;
              margin: 0 auto;
              padding: 20px;
              background-color: #f4f4f4;
            }
            .container {
              background-color: #ffffff;
              border-radius: 12px;
              padding: 40px;
              box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
            }
            .header { text-align: center; margin-bottom: 24px; }
            .logo {
              font-size: 28px;
              font-weight: 700;
              background: linear-gradient(135deg, #F97316 0%, #EA580C 100%);
              -webkit-background-clip: text;
              -webkit-text-fill-color: transparent;
              background-clip: text;
            }
            .button {
              display: inline-block;
              padding: 14px 32px;
              background: linear-gradient(135deg, #F97316 0%, #EA580C 100%);
              color: #ffffff;
              text-decoration: none;
              border-radius: 8px;
              font-weight: 600;
              margin: 20px 0;
            }
            .steps { margin: 24px 0; padding: 0; list-style: none; }
            .steps li {
              padding: 12px 16px;
              margin-bottom: 10px;
              background-color: #f8f9fa;
              border-left: 3px solid #F97316;
              border-radius: 6px;
              color: #444;
              font-size: 15px;
            }
            .footer {
              margin-top: 30px;
              padding-top: 20px;
              border-top: 1px solid #e0e0e0;
              text-align: center;
              color: #666;
              font-size: 14px;
            }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <div class="logo">SiteScore AI</div>
            </div>
            <h2 style="color: #333; margin-bottom: 8px;">Welcome aboard, ${firstName}! 🎉</h2>
            <p style="color: #666; font-size: 16px;">
              Your SiteScore AI account has been created and confirmed. You're all set to turn your website data into a real growth plan.
            </p>
            <p style="color: #444; font-weight: 600; margin-top: 24px;">Here's how to get your first win:</p>
            <ul class="steps">
              <li><strong>1.</strong> Run your first scan on any website URL.</li>
              <li><strong>2.</strong> Let Growth Brain build your prioritized action plan.</li>
              <li><strong>3.</strong> Complete actions and watch your Growth Score climb.</li>
            </ul>
            <div style="text-align: center;">
              <a href="${dashboardLink}" class="button">Get started</a>
            </div>
            <p style="color: #999; font-size: 13px; margin-top: 24px;">
              If you didn't create this account, you can safely ignore this email.
            </p>
            <div class="footer">
              <p>© ${new Date().getFullYear()} SiteScore AI. All rights reserved.</p>
              <p style="margin-top: 10px;">
                <a href="${frontendUrl}" style="color: #F97316; text-decoration: none;">Visit SiteScore AI</a>
              </p>
            </div>
          </div>
        </body>
        </html>
      `,
      text: `Welcome aboard, ${firstName}!

Your SiteScore AI account has been created and confirmed.

Get your first win:
1. Run your first scan on any website URL.
2. Let Growth Brain build your prioritized action plan.
3. Complete actions and watch your Growth Score climb.

Get started: ${dashboardLink}

© ${new Date().getFullYear()} SiteScore AI`,
    };

    const info = await transporter.sendMail(mailOptions);
    console.log('Welcome email sent:', info.messageId);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Error sending welcome email:', error.message);
    return { success: false, message: `Email could not be sent: ${error.message}` };
  }
};

module.exports = {
  sendInvitationEmail,
  sendWelcomeEmail,
};
