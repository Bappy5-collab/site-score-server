const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const axios = require('axios');
const supabase = require('../config/supabase');

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

const generateToken = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '30d' });

// Base URL the providers redirect back to. Must match the registered redirect URI.
const callbackBase = (req) =>
  process.env.OAUTH_CALLBACK_BASE || `${req.protocol}://${req.get('host')}/api/auth`;

const redirectWithToken = (res, token) => res.redirect(`${FRONTEND_URL}/auth/callback?token=${token}`);
const redirectWithError = (res, code) => res.redirect(`${FRONTEND_URL}/login?error=${code}`);

// Find or create a user from an OAuth profile, then return a JWT.
const upsertOAuthUser = async ({ name, email }) => {
  const normalizedEmail = email.toLowerCase().trim();

  const { data: existing } = await supabase
    .from('users')
    .select('_id')
    .eq('email', normalizedEmail)
    .maybeSingle();
  if (existing) return generateToken(existing._id);

  // users.password is NOT NULL — store a random unusable hash for OAuth accounts.
  const randomPassword = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
  const { data: user, error } = await supabase
    .from('users')
    .insert({
      name: (name || normalizedEmail.split('@')[0]).trim(),
      email: normalizedEmail,
      password: randomPassword,
    })
    .select('_id')
    .single();
  if (error) throw error;
  return generateToken(user._id);
};

// ---------------------------------------------------------------- Google ----
const googleStart = (req, res) => {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return redirectWithError(res, 'google_not_configured');
  }
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: `${callbackBase(req)}/google/callback`,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'online',
    prompt: 'select_account',
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
};

const googleCallback = async (req, res) => {
  try {
    const { code } = req.query;
    if (!code) return redirectWithError(res, 'google_failed');

    const { data: tokenRes } = await axios.post(
      'https://oauth2.googleapis.com/token',
      new URLSearchParams({
        code: String(code),
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${callbackBase(req)}/google/callback`,
        grant_type: 'authorization_code',
      }).toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );

    const { data: profile } = await axios.get('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenRes.access_token}` },
    });

    if (!profile.email) return redirectWithError(res, 'google_no_email');
    const token = await upsertOAuthUser({ name: profile.name, email: profile.email });
    redirectWithToken(res, token);
  } catch (e) {
    console.error('Google OAuth error:', e.response?.data || e.message);
    redirectWithError(res, 'google_failed');
  }
};

// ------------------------------------------------------------- Microsoft ----
const msTenant = () => process.env.MICROSOFT_TENANT || 'common';

const microsoftStart = (req, res) => {
  if (!process.env.MICROSOFT_CLIENT_ID || !process.env.MICROSOFT_CLIENT_SECRET) {
    return redirectWithError(res, 'microsoft_not_configured');
  }
  const params = new URLSearchParams({
    client_id: process.env.MICROSOFT_CLIENT_ID,
    response_type: 'code',
    redirect_uri: `${callbackBase(req)}/microsoft/callback`,
    response_mode: 'query',
    scope: 'openid email profile User.Read',
    prompt: 'select_account',
  });
  res.redirect(`https://login.microsoftonline.com/${msTenant()}/oauth2/v2.0/authorize?${params.toString()}`);
};

const microsoftCallback = async (req, res) => {
  try {
    const { code } = req.query;
    if (!code) return redirectWithError(res, 'microsoft_failed');

    const { data: tokenRes } = await axios.post(
      `https://login.microsoftonline.com/${msTenant()}/oauth2/v2.0/token`,
      new URLSearchParams({
        code: String(code),
        client_id: process.env.MICROSOFT_CLIENT_ID,
        client_secret: process.env.MICROSOFT_CLIENT_SECRET,
        redirect_uri: `${callbackBase(req)}/microsoft/callback`,
        grant_type: 'authorization_code',
      }).toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );

    const { data: profile } = await axios.get('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${tokenRes.access_token}` },
    });

    const email = profile.mail || profile.userPrincipalName;
    if (!email) return redirectWithError(res, 'microsoft_no_email');
    const token = await upsertOAuthUser({ name: profile.displayName, email });
    redirectWithToken(res, token);
  } catch (e) {
    console.error('Microsoft OAuth error:', e.response?.data || e.message);
    redirectWithError(res, 'microsoft_failed');
  }
};

module.exports = { googleStart, googleCallback, microsoftStart, microsoftCallback };
