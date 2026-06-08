const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const supabase = require('../config/supabase');
const { sendWelcomeEmail } = require('../utils/emailService');

const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: '30d',
  });
};

const hashPassword = async (password) => {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(password, salt);
};

// @desc    Register a new user
// @route   POST /api/auth/signup
// @access  Public
const signup = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Please provide all fields' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Check if user exists
    const { data: userExists } = await supabase
      .from('users')
      .select('_id')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (userExists) {
      return res.status(400).json({ message: 'User already exists' });
    }

    // Create user
    const { data: user, error } = await supabase
      .from('users')
      .insert({
        name: name.trim(),
        email: normalizedEmail,
        password: await hashPassword(password),
      })
      .select('_id, name, email')
      .single();

    if (error) throw error;

    // Send a branded welcome / confirmation email (fire-and-forget — never block signup).
    sendWelcomeEmail(user.email, user.name).catch((e) =>
      console.error('Welcome email failed:', e.message)
    );

    res.status(201).json({
      _id: user._id,
      name: user.name,
      email: user.email,
      token: generateToken(user._id),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Login user
// @route   POST /api/auth/login
// @access  Public
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Please provide email and password' });
    }

    // Check for user
    const { data: user } = await supabase
      .from('users')
      .select('_id, name, email, password')
      .eq('email', email.toLowerCase().trim())
      .maybeSingle();

    if (user && (await bcrypt.compare(password, user.password))) {
      res.json({
        _id: user._id,
        name: user.name,
        email: user.email,
        token: generateToken(user._id),
      });
    } else {
      res.status(401).json({ message: 'Invalid credentials' });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get current user
// @route   GET /api/auth/me
// @access  Private
const getMe = async (req, res) => {
  try {
    const { data: user, error } = await supabase
      .from('users')
      .select('_id, name, email, role, teamId, subscriptionPlan, periodStartsAt, scansUsedThisPeriod, createdAt')
      .eq('_id', req.user._id)
      .single();

    if (error) throw error;
    res.json(user);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update profile (name, email)
// @route   PUT /api/auth/profile
// @access  Private
const updateProfile = async (req, res) => {
  try {
    const { name, email } = req.body;
    const updates = {};

    if (name) updates.name = name.trim();
    if (email) {
      const normalizedEmail = email.toLowerCase().trim();
      const { data: existing } = await supabase
        .from('users')
        .select('_id')
        .eq('email', normalizedEmail)
        .neq('_id', req.user._id)
        .maybeSingle();
      if (existing) return res.status(400).json({ message: 'Email already in use' });
      updates.email = normalizedEmail;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: 'Nothing to update' });
    }

    const { data: updated, error } = await supabase
      .from('users')
      .update(updates)
      .eq('_id', req.user._id)
      .select('_id, name, email, role, teamId, subscriptionPlan, periodStartsAt, scansUsedThisPeriod, createdAt')
      .single();

    if (error) throw error;
    res.json(updated);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update password
// @route   PUT /api/auth/password
// @access  Private
const updatePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: 'Please provide current and new password' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters' });
    }

    const { data: user, error: fetchError } = await supabase
      .from('users')
      .select('_id, password')
      .eq('_id', req.user._id)
      .single();

    if (fetchError || !user) return res.status(404).json({ message: 'User not found' });

    const match = await bcrypt.compare(currentPassword, user.password);
    if (!match) return res.status(401).json({ message: 'Current password is incorrect' });

    const { error } = await supabase
      .from('users')
      .update({ password: await hashPassword(newPassword) })
      .eq('_id', req.user._id);

    if (error) throw error;
    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = { signup, login, getMe, updateProfile, updatePassword };
