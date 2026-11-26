const crypto = require('crypto');
const { Student, User, University, Course } = require('../models');
const { putObject, deleteObject, generateStoragePath } = require('../utils/storage');
const { createNotification } = require('./notificationController');
const { canAccessUniversity } = require('../utils/universityAccess');

// Direct student registration. Every sales staff member and activated agent has one permanent link
// (and QR code); a student who registers through it is filed under that person. The link is meant to be
// shared widely (events, social media), so the form is public and only ever creates a new record.

// Staff positions that recruit students (null = super admin)
const LINK_ROLES = [null, 'account_manager', 'head_recruitment', 'head_admission'];
const STUDENT_TYPES = ['International Student', 'Local (Malaysian) Student'];
const DOCUMENT_FIELDS = { passport: 'Passport', photo: 'Photo', results: 'Results' };
const INVALID_LINK = 'This registration link is no longer valid. Please ask QStudy for a new one.';

const fail = (res, status, detail) => res.status(status).json({ success: false, detail });
const newCode = () => crypto.randomBytes(12).toString('hex');
const buildLink = (code) => `${process.env.FRONTEND_URL || 'http://localhost:3000'}/register/student/${code}`;
// Agents must be activated, the same rule as for registering students by hand
const canHaveLink = (user) => (user.role === 'agent'
  ? Boolean(user.isActivated)
  : user.role === 'admin' && LINK_ROLES.includes(user.staffRole || null));
const noLinkReason = (user) => (user.role === 'agent'
  ? 'Your student link is available once your account is activated.'
  : 'Your role does not have a student registration link.');

// The active staff member or agent behind a code, or null
const findOwner = async (code) => {
  if (!/^[a-f0-9]{24}$/.test(code || '')) return null;
  const owner = await User.findOne({ where: { studentLinkCode: code, status: 'active' } });
  return owner && canHaveLink(owner) ? owner : null;
};

// Malaysian universities the link owner may recruit for (an agent can be limited to some)
const universitiesFor = async (owner) => {
  const all = await University.findAll({ where: { status: 'active' }, order: [['name', 'ASC']] });
  return all.filter((u) => (!u.country || u.country.trim().toLowerCase() === 'malaysia')
    && canAccessUniversity(owner, { id: u.id, country: u.country || 'Malaysia' }));
};

// @route GET /api/student-links/mine    (staff, agents) - the link, created on first use
exports.getMine = async (req, res) => {
  try {
    if (!canHaveLink(req.user)) return fail(res, 403, noLinkReason(req.user));
    if (!req.user.studentLinkCode) {
      req.user.studentLinkCode = newCode();
      await req.user.save();
    }
    res.json({ link: buildLink(req.user.studentLinkCode) });
  } catch (error) {
    console.error('Student link error:', error);
    fail(res, 500, 'Server error');
  }
};

// @route POST /api/student-links/mine/regenerate    (staff) - the old link and QR code stop working
exports.regenerate = async (req, res) => {
  try {
    if (!canHaveLink(req.user)) return fail(res, 403, noLinkReason(req.user));
    req.user.studentLinkCode = newCode();
    await req.user.save();
    res.json({ link: buildLink(req.user.studentLinkCode) });
  } catch (error) {
    console.error('Student link regenerate error:', error);
    fail(res, 500, 'Server error');
  }
};

// @route GET /api/student-links/:code    (public) - what the form needs. No commission or contact data.
exports.getForm = async (req, res) => {
  try {
    const owner = await findOwner(req.params.code);
    if (!owner) return fail(res, 404, INVALID_LINK);
    const universities = await universitiesFor(owner);
    const courses = await Course.findAll({ where: { status: 'active' }, order: [['name', 'ASC']] });
    res.json({
      ownerName: owner.role === 'agent' ? owner.agencyName || owner.name : owner.name,
      isAgent: owner.role === 'agent',
      universities: universities.map((u) => ({ id: u.id, name: u.name })),
      courses: courses.map((c) => {
        const json = c.toJSON();
        return { id: json.id, name: json.name, universityIds: json.universityIds || [] };
      })
    });
  } catch (error) {
    console.error('Student form error:', error);
    fail(res, 500, 'Server error');
  }
};

// @route POST /api/student-links/:code/register    (public, multipart)
exports.register = async (req, res) => {
  const stored = [];
  try {
    const owner = await findOwner(req.params.code);
    if (!owner) return fail(res, 404, INVALID_LINK);

    // The body is multipart and unchecked, so only known text fields are read
    const body = req.body || {};
    const text = (key, max = 200) => (typeof body[key] === 'string' ? body[key].trim().slice(0, max) : '');
    const name = text('name', 100);
    const email = text('email').toLowerCase();
    const phone = text('phone', 30);
    const studentType = text('studentType') || STUDENT_TYPES[0];
    const education = text('education');

    if (name.length < 2) return fail(res, 400, 'Please enter your full name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, 'Please enter a valid email address.');
    if (!/^\+?[0-9]{8,15}$/.test(phone.replace(/[\s()-]/g, ''))) {
      return fail(res, 400, 'Please enter a valid phone number with the country code.');
    }
    if (!STUDENT_TYPES.includes(studentType)) return fail(res, 400, 'Please select a student category.');
    if (!education) return fail(res, 400, 'Please enter your highest qualification.');
    if (text('consent') !== 'true') return fail(res, 400, 'Please agree to be contacted before submitting.');
    if (await Student.findOne({ where: { email } })) {
      return fail(res, 409, 'This email is already registered. Please contact QStudy.');
    }

    // University and course are optional: many students have not decided yet
    const universityId = text('universityId');
    const university = universityId ? (await universitiesFor(owner)).find((u) => u.id === universityId) : null;
    if (universityId && !university) return fail(res, 400, 'Please choose a university from the list.');
    const courseName = text('courseInterested');

    const studentId = crypto.randomUUID();
    const now = new Date().toISOString();
    const documents = [];
    for (const [field, category] of Object.entries(DOCUMENT_FIELDS)) {
      const file = req.files?.[field]?.[0];
      if (!file) continue;
      const path = generateStoragePath(`students/${studentId}`, file.originalname);
      const result = await putObject(path, file.buffer, file.mimetype);
      stored.push(result.path);
      const id = crypto.randomUUID();
      documents.push({
        id,
        _id: id,
        storagePath: result.path,
        originalFilename: file.originalname,
        contentType: file.mimetype,
        size: result.size,
        category,
        name: null,
        status: 'Submitted',
        uploadedAt: now,
        uploadedBy: null,
        history: [{ action: 'Submitted', from: null, to: 'Submitted', remarks: 'Uploaded by the student at registration', by: null, at: now }]
      });
    }

    // No application is created here: staff check the details first
    await Student.create({
      id: studentId,
      agentId: owner.id,
      name,
      email,
      phone,
      country: 'Malaysia',
      education,
      courseInterested: courseName || null,
      notes: text('message', 1000),
      documents,
      customFields: {
        registrationSource: 'student_link',
        studentType,
        nationality: text('nationality', 100) || (studentType === STUDENT_TYPES[1] ? 'Malaysia' : ''),
        universityId: university ? university.id : '',
        university: university ? university.name : '',
        universityName: university ? university.name : '',
        courseInterested: courseName,
        consentAcceptedAt: now
      }
    });

    await createNotification({
      recipient: owner.id,
      title: 'New student registration',
      message: `${name} registered through your student link.`,
      type: 'info',
      relatedId: studentId,
      relatedModel: 'Student'
    });

    res.status(201).json({ success: true });
  } catch (error) {
    await Promise.all(stored.map((p) => deleteObject(p)));
    if (error.statusCode && error.statusCode < 500) return fail(res, error.statusCode, error.message);
    console.error('Student self-registration error:', error);
    fail(res, 500, 'Server error');
  }
};
