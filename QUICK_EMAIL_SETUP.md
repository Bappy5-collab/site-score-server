# Quick Email Setup Guide

## Step 1: Create `.env` file in `server/` directory

Create a file named `.env` in the `server/` folder with the following content:

```env
# Database
MONGODB_URI=your-mongodb-connection-string

# JWT
JWT_SECRET=your-jwt-secret-key

# Server
PORT=5000
FRONTEND_URL=http://localhost:3000

# Email Configuration (REQUIRED for sending invitation emails)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password-here
```

## Step 2: Gmail Setup (Recommended)

### For Gmail users:

1. **Enable 2-Step Verification:**
   - Go to: https://myaccount.google.com/security
   - Enable "2-Step Verification"

2. **Generate App Password:**
   - Go to: https://myaccount.google.com/apppasswords
   - Select "Mail" as the app
   - Select "Other (Custom name)" as the device
   - Enter "SiteScore AI" as the name
   - Click "Generate"
   - Copy the 16-character password (it will look like: `abcd efgh ijkl mnop`)

3. **Add to `.env` file:**
   ```env
   SMTP_USER=your-email@gmail.com
   SMTP_PASS=abcdefghijklmnop
   ```
   (Remove spaces from the app password)

## Step 3: Restart Server

After adding the email credentials:
1. Stop the server (Ctrl+C)
2. Restart: `npm run dev` or `npm start`

## Step 4: Test

1. Go to Team page
2. Click "Invite Member"
3. Enter an email address
4. Click "Send Invite"
5. Check the email inbox - you should receive the invitation email!

## Alternative Email Providers

### Outlook/Hotmail:
```env
SMTP_HOST=smtp-mail.outlook.com
SMTP_PORT=587
SMTP_USER=your-email@outlook.com
SMTP_PASS=your-password
```

### Yahoo:
```env
SMTP_HOST=smtp.mail.yahoo.com
SMTP_PORT=587
SMTP_USER=your-email@yahoo.com
SMTP_PASS=your-app-password
```

## Troubleshooting

### Error: "Missing credentials for PLAIN"
- Make sure `SMTP_USER` and `SMTP_PASS` are set in `.env`
- Restart the server after adding credentials

### Error: "Invalid login"
- For Gmail: Make sure you're using App Password, not regular password
- Check that 2-Step Verification is enabled

### Email not sending but no error
- Check spam folder
- Verify email address is correct
- Check server logs for errors

## Important Notes

- **Never commit `.env` file to Git** - it contains sensitive information
- **App Password is different from regular password** - you must generate it
- **2-Step Verification is required** for Gmail App Passwords
