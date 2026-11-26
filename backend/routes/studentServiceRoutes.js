const express = require('express');
const router = express.Router();
const { requireAccess, list, searchStudents, save, downloadTicket } = require('../controllers/studentServiceController');
const { protect } = require('../middleware/auth');

router.use(protect, requireAccess);

router.get('/', list);
router.get('/students', searchStudents);
router.put('/:studentId', save);
router.get('/:studentId/ticket', downloadTicket);

module.exports = router;
