# Email Setup Guide for Team Invitations

## Error: Missing credentials for "PLAIN"

This error occurs when SMTP email credentials are not configured in your `.env` file.

## Quick Setup

### Option 1: Gmail (Recommended for Development)

1. **Enable 2-Step Verification** on your Gmail account:
   - Go to https://myaccount.google.com/security
   - Enable 2-Step Verification

2. **Generate App Password**:
   - Go to https://myaccount.google.com/apppasswords
   - Select "Mail" and "Other (Custom name)"
   - Enter "SiteScore AI" as the name
   - Copy the 16-character password

3. **Add to `.env` file** in `server/` directory:
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=your-email@gmail.com
   SMTP_PASS=your-16-character-app-password
   FRONTEND_URL=http://localhost:3000
   ```

### Option 2: Other Email Providers

#### Outlook/Hotmail
```env
SMTP_HOST=smtp-mail.outlook.com
SMTP_PORT=587
SMTP_USER=your-email@outlook.com
SMTP_PASS=your-password
```

#### Yahoo
```env
SMTP_HOST=smtp.mail.yahoo.com
SMTP_PORT=587
SMTP_USER=your-email@yahoo.com
SMTP_PASS=your-app-password
```

#### Custom SMTP Server
```env
SMTP_HOST=your-smtp-server.com
SMTP_PORT=587
SMTP_USER=your-email@domain.com
SMTP_PASS=your-password
```

## Alternative: Manual Token Sharing

If you don't want to configure email right now, the system will still work:

1. When you invite a member, you'll receive a token
2. Share the token manually with the team member
3. They can use the token in the "Accept Invite" dialog

The invite link format is:
```
http://localhost:3000/team?token=YOUR_TOKEN_HERE
```

## Testing Email Configuration

After setting up credentials, restart your server and try inviting a member. You should see:
- ✅ "Invite sent successfully via email" message
- ✅ Email received in the invited user's inbox

If you still see errors:
- Check that credentials are correct
- Verify 2-Step Verification is enabled (for Gmail)
- Make sure you're using App Password, not regular password (for Gmail)
- Check firewall/network restrictions

## Production Setup

For production, consider using:
- **SendGrid** (recommended)
- **Mailgun**
- **Amazon SES**
- **Postmark**

These services provide better deliverability and analytics.
