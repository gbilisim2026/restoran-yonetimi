const crypto = require("crypto");

function requireAuth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: "Giriş yapmanız gerekiyor." });
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session.user) return res.status(401).json({ error: "Giriş yapmanız gerekiyor." });
    if (!roles.includes(req.session.user.role)) return res.status(403).json({ error: "Bu işlem için yetkiniz yok." });
    next();
  };
}

function csrfProtection(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString("hex");
  const token = req.get("X-CSRF-Token");
  if (!token || token !== req.session.csrfToken) {
    return res.status(403).json({ error: "CSRF doğrulaması başarısız." });
  }
  next();
}

module.exports = { requireAuth, requireRole, csrfProtection };
