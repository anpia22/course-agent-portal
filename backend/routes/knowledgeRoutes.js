const express = require('express');
const router = express.Router();
const multer = require('multer');
const { Op } = require('sequelize');
const { putObject, deleteObject, generateStoragePath } = require('../utils/storage');
const { KnowledgeVideo } = require('../models');
const { protect, restrictToSuperAdminOr } = require('../middleware/auth');
const { isUuid } = require('../utils/universityContent');

// How-to videos for the Knowledge Center. Everyone signed in reads those meant for them; the super
// admin adds and removes them. The written guides live in the front end.

const AUDIENCES = ['all', 'staff', 'agent'];
const fail = (res, status, detail) => res.status(status).json({ success: false, detail });
const isHttpsUrl = (value) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    console.error('Knowledge video error:', error);
    fail(res, 500, 'Server error');
  }
};

// Where uploaded videos are served from (see server.js); the rest of `url` is the file's random name
const UPLOAD_PREFIX = '/uploads/knowledge-videos/';
const MAX_UPLOAD_MB = 100;
const videoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (['video/mp4', 'video/webm'].includes(file.mimetype)) return cb(null, true);
    const error = new Error('Only MP4 or WebM videos can be uploaded.');
    error.statusCode = 400;
    cb(error);
  }
}).single('file');
// The shared error handler reports a 10MB limit, so this one is answered here
const acceptVideo = (req, res, next) => videoUpload(req, res, (error) => {
  if (error && error.code === 'LIMIT_FILE_SIZE') return fail(res, 400, `The video must be ${MAX_UPLOAD_MB}MB or smaller.`);
  next(error);
});

// The fields a linked and an uploaded video share, or { error }
const readDetails = (body = {}) => {
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 150) : '';
  const audience = body.audience || 'all';
  if (!title) return { error: 'A title is required.' };
  if (!AUDIENCES.includes(audience)) return { error: 'Choose who sees the video.' };
  const section = typeof body.section === 'string' && /^[a-z0-9_:-]{1,120}$/.test(body.section) ? body.section : null;
  return { title, audience, section };
};

router.use(protect);

router.get('/videos', handle(async (req, res) => {
  const superAdmin = req.user.role === 'admin' && !req.user.staffRole;
  const where = superAdmin ? {} : { audience: { [Op.in]: ['all', req.user.role === 'agent' ? 'agent' : 'staff'] } };
  res.json(await KnowledgeVideo.findAll({ where, order: [['createdAt', 'ASC']] }));
}));

router.post('/videos', restrictToSuperAdminOr(), handle(async (req, res) => {
  const details = readDetails(req.body);
  if (details.error) return fail(res, 400, details.error);
  const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  if (url.length > 500 || !isHttpsUrl(url)) return fail(res, 400, 'Enter a video link starting with https://');
  res.status(201).json(await KnowledgeVideo.create({ ...details, url }));
}));

// The role is checked before the file is read
router.post('/videos/upload', restrictToSuperAdminOr(), acceptVideo, handle(async (req, res) => {
  const details = readDetails(req.body);
  if (details.error) return fail(res, 400, details.error);
  if (!req.file) return fail(res, 400, 'Choose a video file.');
  let storagePath;
  try {
    storagePath = generateStoragePath('knowledge-videos', req.file.originalname);
    await putObject(storagePath, req.file.buffer, req.file.mimetype);
  } catch (error) {
    if (error.statusCode === 400) return fail(res, 400, error.message);
    throw error;
  }
  res.status(201).json(await KnowledgeVideo.create({ ...details, url: `${UPLOAD_PREFIX}${storagePath.split('/').pop()}` }));
}));

router.delete('/videos/:id', restrictToSuperAdminOr(), handle(async (req, res) => {
  const video = isUuid(req.params.id) ? await KnowledgeVideo.findByPk(req.params.id) : null;
  if (!video) return fail(res, 404, 'Video not found');
  await video.destroy();
  if (video.url.startsWith(UPLOAD_PREFIX)) {
    await deleteObject(`admin-portal/knowledge-videos/${video.url.slice(UPLOAD_PREFIX.length)}`);
  }
  res.json({ success: true });
}));

module.exports = router;
