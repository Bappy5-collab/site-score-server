const admin = (req, res, next) => {
  // This middleware should be used after protect middleware
  // So req.user should already be set
  if (!req.user) {
    return res.status(401).json({ message: 'Not authorized' });
  }

  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Access denied. Admin only.' });
  }

  next();
};

module.exports = { admin };
