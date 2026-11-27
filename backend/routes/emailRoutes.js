const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const c = require('../controllers/emailController');
const { protect, restrictToSuperAdminOr } = require('../middleware/auth');

// Staff who work with students may send; only the super admin and Head of Admission change templates
const canSend = restrictToSuperAdminOr('account_manager', 'head_recruitment', 'head_admission');
const canEditTemplates = restrictToSuperAdminOr('head_admission');

// Per staff member, to limit the damage a misused account could do
const sendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_STUDENT_EMAIL) || 100,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user.id),
  handler: (req, res) => res.status(429).json({ success: false, detail: 'Too many emails sent. Please try again later.' })
});

router.use(protect);

router.get('/templates', canSend, c.listTemplates);
router.post('/templates', canEditTemplates, c.createTemplate);
router.put('/templates/:id', canEditTemplates, c.updateTemplate);
router.delete('/templates/:id', canEditTemplates, c.deleteTemplate);

router.get('/students/:studentId', canSend, c.history);
router.post('/students/:studentId', canSend, sendLimiter, c.send);

module.exports = router;
