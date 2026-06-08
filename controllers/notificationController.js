const supabase = require('../config/supabase');

// @desc    Get user notifications
// @route   GET /api/notifications
// @access  Private
const getNotifications = async (req, res) => {
  try {
    const userId = req.user._id;
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('userId', userId)
      .order('createdAt', { ascending: false })
      .limit(50);

    if (error) throw error;
    res.json(data);
  } catch (error) {
    console.error('Error getting notifications:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Mark notification as read
// @route   PATCH /api/notifications/:id/read
// @access  Private
const markAsRead = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user._id;

    const { data: notification, error } = await supabase
      .from('notifications')
      .update({ read: true })
      .eq('_id', id)
      .eq('userId', userId)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    // Emit read status update
    const io = req.app.get('io');
    if (io) {
      io.to(`user-${userId}`).emit('notification-read', notification._id);
    }

    res.json(notification);
  } catch (error) {
    console.error('Error marking notification as read:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Mark all notifications as read
// @route   PATCH /api/notifications/read-all
// @access  Private
const markAllAsRead = async (req, res) => {
  try {
    const userId = req.user._id;
    const { error } = await supabase
      .from('notifications')
      .update({ read: true })
      .eq('userId', userId)
      .eq('read', false);

    if (error) throw error;
    res.json({ message: 'All notifications marked as read' });
  } catch (error) {
    console.error('Error marking all notifications as read:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Get unread count
// @route   GET /api/notifications/unread-count
// @access  Private
const getUnreadCount = async (req, res) => {
  try {
    const userId = req.user._id;
    const { count, error } = await supabase
      .from('notifications')
      .select('_id', { count: 'exact', head: true })
      .eq('userId', userId)
      .eq('read', false);

    if (error) throw error;
    res.json({ count: count || 0 });
  } catch (error) {
    console.error('Error getting unread count:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Helper function to create notification
const createNotification = async (userId, message, type = 'info', link = null, io = null) => {
  try {
    const { data: notification, error } = await supabase
      .from('notifications')
      .insert({ userId, message, type, link })
      .select()
      .single();

    if (error) throw error;

    // Emit real-time notification to user
    if (io) {
      io.to(`user-${userId}`).emit('new-notification', notification);
    }

    return notification;
  } catch (error) {
    console.error('Error creating notification:', error);
  }
};

module.exports = {
  getNotifications,
  markAsRead,
  markAllAsRead,
  getUnreadCount,
  createNotification,
};
