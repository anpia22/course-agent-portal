const express = require('express');
const router = express.Router();
const { getReport } = require('../controllers/reportController');
const { protect, restrictToSuperAdminOr } = require('../middleware/auth');

router.get('/', protect, restrictToSuperAdminOr('head_admission', 'account_manager'), getReport);

module.exports = router;
