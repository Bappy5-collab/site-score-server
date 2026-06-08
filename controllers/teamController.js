const supabase = require('../config/supabase');
const crypto = require('crypto');

// Build the populated team shape the frontend expects:
//   { _id, name, ownerId, members: [{ userId: {_id,name,email}, role, joinedAt }], invites: [...] }
const buildTeamResponse = async (teamId) => {
  const { data: team } = await supabase.from('teams').select('*').eq('_id', teamId).maybeSingle();
  if (!team) return null;

  const [{ data: memberRows }, { data: inviteRows }] = await Promise.all([
    supabase.from('team_members').select('userId, role, joinedAt').eq('teamId', teamId),
    supabase.from('team_invites').select('email, token, invitedBy, createdAt').eq('teamId', teamId),
  ]);

  const members = memberRows || [];
  const userIds = members.map((m) => m.userId).filter(Boolean);
  const usersById = {};
  if (userIds.length) {
    const { data: users } = await supabase.from('users').select('_id, name, email').in('_id', userIds);
    (users || []).forEach((u) => {
      usersById[u._id] = u;
    });
  }

  return {
    _id: team._id,
    name: team.name,
    ownerId: team.ownerId,
    createdAt: team.createdAt,
    updatedAt: team.updatedAt,
    members: members.map((m) => ({
      userId: usersById[m.userId] || { _id: m.userId, name: 'Unknown', email: '' },
      role: m.role,
      joinedAt: m.joinedAt,
    })),
    invites: (inviteRows || []).map((inv) => ({
      email: inv.email,
      token: inv.token,
      invitedBy: inv.invitedBy,
      createdAt: inv.createdAt,
    })),
  };
};

// Is the user an admin (owner or admin member) of the given team?
const isTeamAdmin = async (team, userId) => {
  if (String(team.ownerId) === String(userId)) return true;
  const { data: membership } = await supabase
    .from('team_members')
    .select('role')
    .eq('teamId', team._id)
    .eq('userId', userId)
    .maybeSingle();
  return !!membership && membership.role === 'admin';
};

// @desc    Create team
// @route   POST /api/team
// @access  Private
const createTeam = async (req, res) => {
  try {
    const { name } = req.body;
    const userId = req.user._id;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Team name is required' });
    }

    // Create the team
    const { data: team, error } = await supabase
      .from('teams')
      .insert({ name: name.trim(), ownerId: userId })
      .select()
      .single();
    if (error) throw error;

    // Add the creator as an admin member
    const { error: memberError } = await supabase
      .from('team_members')
      .insert({ teamId: team._id, userId, role: 'admin' });
    if (memberError) throw memberError;

    // Link the user to the team
    const { error: userError } = await supabase
      .from('users')
      .update({ teamId: team._id })
      .eq('_id', userId);
    if (userError) throw userError;

    const populatedTeam = await buildTeamResponse(team._id);
    res.status(201).json(populatedTeam);
  } catch (error) {
    console.error('Error creating team:', error);
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// @desc    Get user's team
// @route   GET /api/team
// @access  Private
const getTeam = async (req, res) => {
  try {
    const userId = req.user._id;
    const { data: user } = await supabase
      .from('users')
      .select('teamId')
      .eq('_id', userId)
      .maybeSingle();

    if (!user || !user.teamId) {
      return res.json(null);
    }

    const team = await buildTeamResponse(user.teamId);
    res.json(team); // may be null if the team was deleted
  } catch (error) {
    console.error('Error getting team:', error);
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// @desc    Invite member to team
// @route   POST /api/team/invite
// @access  Private
const inviteMember = async (req, res) => {
  try {
    const { email } = req.body;
    const userId = req.user._id;

    if (!email || !email.trim()) {
      return res.status(400).json({ message: 'Email is required' });
    }

    const { data: user } = await supabase
      .from('users')
      .select('teamId')
      .eq('_id', userId)
      .maybeSingle();

    if (!user || !user.teamId) {
      return res.status(400).json({ message: 'You are not part of a team' });
    }

    const { data: team } = await supabase
      .from('teams')
      .select('*')
      .eq('_id', user.teamId)
      .maybeSingle();
    if (!team) {
      return res.status(404).json({ message: 'Team not found' });
    }

    if (!(await isTeamAdmin(team, userId))) {
      return res.status(403).json({ message: 'Only admins can invite members' });
    }

    // Already a member of this team?
    const { data: existingUser } = await supabase
      .from('users')
      .select('_id, teamId')
      .eq('email', email.trim())
      .maybeSingle();
    if (existingUser && existingUser.teamId && String(existingUser.teamId) === String(team._id)) {
      return res.status(400).json({ message: 'User is already a member of this team' });
    }

    const token = crypto.randomBytes(32).toString('hex');
    const { error: inviteError } = await supabase
      .from('team_invites')
      .insert({ teamId: team._id, email: email.trim(), token, invitedBy: userId });
    if (inviteError) throw inviteError;

    // Token-based invite flow: return the token/link for the inviter to share.
    res.json({
      message: 'Invite created. Share the token or link with your teammate.',
      token,
      emailSent: false,
    });
  } catch (error) {
    console.error('Error inviting member:', error);
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// @desc    Accept team invite
// @route   POST /api/team/accept-invite
// @access  Private
const acceptInvite = async (req, res) => {
  try {
    const { token } = req.body;
    const userId = req.user._id;

    if (!token) {
      return res.status(400).json({ message: 'Invite token is required' });
    }

    const { data: invite } = await supabase
      .from('team_invites')
      .select('*')
      .eq('token', token)
      .maybeSingle();
    if (!invite) {
      return res.status(404).json({ message: 'Invalid invite token' });
    }

    const teamId = invite.teamId;

    // Already a member?
    const { data: existingMember } = await supabase
      .from('team_members')
      .select('_id')
      .eq('teamId', teamId)
      .eq('userId', userId)
      .maybeSingle();
    if (existingMember) {
      // Clean up the consumed invite anyway
      await supabase.from('team_invites').delete().eq('_id', invite._id);
      return res.status(400).json({ message: 'You are already a member of this team' });
    }

    // Add the user as a member
    const { error: memberError } = await supabase
      .from('team_members')
      .insert({ teamId, userId, role: 'member' });
    if (memberError) throw memberError;

    // Remove the consumed invite and link the user to the team
    await supabase.from('team_invites').delete().eq('_id', invite._id);
    await supabase.from('users').update({ teamId }).eq('_id', userId);

    const populatedTeam = await buildTeamResponse(teamId);

    // Emit real-time update to all team members
    const io = req.app.get('io');
    if (io) {
      io.to(`team-${teamId}`).emit('member-added', {
        team: populatedTeam,
        newMember: {
          userId: req.user._id,
          name: req.user.name,
          email: req.user.email,
        },
      });
    }

    res.json({ message: 'Successfully joined team', team: populatedTeam });
  } catch (error) {
    console.error('Error accepting invite:', error);
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

module.exports = { createTeam, getTeam, inviteMember, acceptInvite };
