const express = require('express');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const { getMine, regenerate, getForm, register } = require('../controllers/studentLinkController');
const { protect } = require('../middleware/auth');

// Generous, because everyone at an event can share one Wi-Fi address
const publicLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_STUDENT_FORM) || 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ success: false, detail: 'Too many attempts. Please try again later.' })
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 3, fields: 20 },
  fileFilter: (req, file, cb) => {
    if (['application/pdf', 'image/jpeg', 'image/png'].includes(file.mimetype)) return cb(null, true);
    const error = new Error('Only PDF, JPG and PNG files can be uploaded.');
    error.statusCode = 400;
    cb(error);
  }
}).fields([{ name: 'passport', maxCount: 1 }, { name: 'photo', maxCount: 1 }, { name: 'results', maxCount: 1 }]);

// The shared error handler reports a 10MB limit, so the 5MB one is answered here
const uploadFiles = (req, res, next) => upload(req, res, (error) => {
  if (error && error.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ success: false, detail: 'Each file must be 5MB or smaller.' });
  }
  next(error);
});

// Staff: their own link (declared before the public /:code routes)
router.get('/mine', protect, getMine);
router.post('/mine/regenerate', protect, regenerate);

// Public: the code only says which staff member the student belongs to
router.get('/:code', publicLimiter, getForm);
router.post('/:code/register', publicLimiter, uploadFiles, register);

module.exports = router;
