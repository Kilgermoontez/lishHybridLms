function requireRole(allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to access this resource.' });
    }
    return next();
  };
}

function requireAdminPermission(permission) {
  return (req, res, next) => {
    const permissions = req.user?.admin_permissions;
    if (req.user?.is_super_admin
      || (req.user?.role === 'admin' && req.user?.is_super_admin === undefined)
      || (Array.isArray(permissions) && permissions.includes(permission))) return next();
    return res.status(403).json({ error: 'This administrator account does not have access to this section.' });
  };
}

function requireSuperAdmin(req, res, next) {
  if (req.user?.is_super_admin
    || (req.user?.role === 'admin' && req.user?.is_super_admin === undefined)) return next();
  return res.status(403).json({ error: 'Only the super administrator can perform this action.' });
}

module.exports = { requireRole, requireAdminPermission, requireSuperAdmin };
