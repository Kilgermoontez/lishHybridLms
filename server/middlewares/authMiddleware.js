const jwt = require('jsonwebtoken');
const UserModel = require('../models/UserModel');

async function authenticateToken(req, res, next) {
  const authorization = req.get('authorization') || '';
  const [scheme, token] = authorization.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Your session is invalid or has expired.' });
  }
  if (claims.resetAuth === true) {
    return res.status(401).json({ error: 'Your session is invalid or has expired.' });
  }

  const user = await UserModel.findById(claims.sub);
  if (!user) return res.status(401).json({ error: 'Your account no longer exists.' });
  if (!user.is_active) return res.status(403).json({ error: 'Your account is suspended. Contact an administrator.' });
  req.user = {
    id: user.id, role: user.role, email: user.email, fullName: user.full_name,
    is_super_admin: user.is_super_admin,
    admin_permissions: user.admin_permissions,
  };
  if (user.must_reset_password) {
    const path = (req.originalUrl || '').split('?')[0];
    const allowed = (req.method === 'GET' && path === '/api/auth/me')
      || (req.method === 'POST' && ['/api/auth/password/otp', '/api/audit/logout'].includes(path))
      || (req.method === 'PATCH' && path === '/api/auth/password');
    if (!allowed) return res.status(403).json({ error: 'You must change your password before accessing your account.' });
  }
  return next();
}

module.exports = { authenticateToken };
