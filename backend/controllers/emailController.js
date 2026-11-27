const { EmailTemplate, StudentEmail, Student } = require('../models');
const { sendEmail, escapeHtml, isEmailConfigured } = require('../utils/email');
const { canAccessAgent } = require('../utils/agentScope');
const { isUuid } = require('../utils/universityContent');

// Email templates, and emails from staff to students.

const fail = (res, status, detail) => res.status(status).json({ success: false, detail });
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
// A subject is one line
const oneLine = (value) => value.replace(/[\r\n]+/g, ' ');
const PLACEHOLDER = /\{\{\s*[\w]+\s*\}\}/;

const readTemplate = (body = {}) => ({
  name: text(body.name, 100),
  subject: oneLine(text(body.subject, 200)),
  body: text(body.body, 5000)
});
const missingField = (t) => !t.name || !t.subject || !t.body;

// @route GET /api/emails/templates
exports.listTemplates = async (req, res) => {
  try {
    res.json(await EmailTemplate.findAll({ order: [['name', 'ASC']] }));
  } catch (error) {
    console.error('Email template list error:', error);
    fail(res, 500, 'Server error');
  }
};

// @route POST /api/emails/templates
exports.createTemplate = async (req, res) => {
  try {
    const values = readTemplate(req.body);
    if (missingField(values)) return fail(res, 400, 'A name, subject and message are all required.');
    res.status(201).json(await EmailTemplate.create({ ...values, createdBy: req.user.id }));
  } catch (error) {
    console.error('Email template create error:', error);
    fail(res, 500, 'Server error');
  }
};

// @route PUT /api/emails/templates/:id
exports.updateTemplate = async (req, res) => {
  try {
    const template = isUuid(req.params.id) ? await EmailTemplate.findByPk(req.params.id) : null;
    if (!template) return fail(res, 404, 'Template not found');
    const values = readTemplate(req.body);
    if (missingField(values)) return fail(res, 400, 'A name, subject and message are all required.');
    res.json(await template.update(values));
  } catch (error) {
    console.error('Email template update error:', error);
    fail(res, 500, 'Server error');
  }
};

// @route DELETE /api/emails/templates/:id
exports.deleteTemplate = async (req, res) => {
  try {
    const template = isUuid(req.params.id) ? await EmailTemplate.findByPk(req.params.id) : null;
    if (!template) return fail(res, 404, 'Template not found');
    await template.destroy();
    res.json({ success: true });
  } catch (error) {
    console.error('Email template delete error:', error);
    fail(res, 500, 'Server error');
  }
};

// The student, if this staff member may work with them (Account Managers: their own only)
const findStudent = async (id, user) => {
  const student = isUuid(id) ? await Student.findByPk(id) : null;
  if (!student || !(await canAccessAgent(user, student.agentId))) return null;
  return student;
};

// @route GET /api/emails/students/:studentId - what has been sent to this student
exports.history = async (req, res) => {
  try {
    const student = await findStudent(req.params.studentId, req.user);
    if (!student) return fail(res, 404, 'Student not found');
    res.json(await StudentEmail.findAll({
      where: { studentId: student.id },
      attributes: ['id', 'subject', 'sentByName', 'createdAt'],
      order: [['createdAt', 'DESC']],
      limit: 20
    }));
  } catch (error) {
    console.error('Email history error:', error);
    fail(res, 500, 'Server error');
  }
};

// @route POST /api/emails/students/:studentId  { subject, body }
// The address always comes from the student's record, never from the request.
exports.send = async (req, res) => {
  try {
    const student = await findStudent(req.params.studentId, req.user);
    if (!student) return fail(res, 404, 'Student not found');
    if (!student.email) return fail(res, 400, 'This student has no email address.');

    const subject = oneLine(text(req.body?.subject, 200));
    const body = text(req.body?.body, 5000);
    if (!subject || !body) return fail(res, 400, 'A subject and a message are required.');
    if (PLACEHOLDER.test(subject) || PLACEHOLDER.test(body)) {
      return fail(res, 400, 'Replace the remaining {{...}} placeholders before sending.');
    }
    if (!isEmailConfigured()) return fail(res, 503, 'Email is not set up on the server, so nothing was sent.');

    const html = `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #111827; line-height: 1.5;">${escapeHtml(body).replace(/\r?\n/g, '<br>')}</div>`;
    try {
      // Replies go to the staff member, not to the portal's sending address
      await sendEmail(student.email, subject, html, { replyTo: req.user.email });
    } catch (error) {
      console.error('Student email failed:', error.message);
      return fail(res, 502, 'The email could not be sent. Please try again later.');
    }

    const record = await StudentEmail.create({
      studentId: student.id,
      sentBy: req.user.id,
      sentByName: req.user.name,
      toEmail: student.email,
      subject,
      body
    });
    res.status(201).json({ id: record.id });
  } catch (error) {
    console.error('Student email error:', error);
    fail(res, 500, 'Server error');
  }
};
