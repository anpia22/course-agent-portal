const { Op } = require('sequelize');
const { Student, User, Application, StudentServiceRecord } = require('../models');
const { getObject } = require('../utils/storage');
const { isUuid } = require('../utils/universityContent');
const { createNotification } = require('./notificationController');

// Student service: arrivals, airport pickup, accommodation and transport.
// The Student Service team and the super admin arrange everything. An agent sees their own students,
// gives the arrival details and says which services are needed.

// The details each part holds besides `needed` and `status`, with their maximum length
const PARTS = {
  pickup: { statuses: ['requested', 'assigned', 'completed'], fields: { driverName: 100, driverPhone: 30, notes: 500 } },
  accommodation: { statuses: ['requested', 'arranged', 'moved_in'], fields: { place: 150, address: 300, moveInDate: 10, notes: 500 } },
  transport: { statuses: ['requested', 'arranged', 'completed'], fields: { date: 10, from: 150, to: 150, notes: 500 } }
};
const DATE_FIELDS = ['moveInDate', 'date'];
// The same three services as the visa pipeline's arrival package
const PIPELINE_KEYS = { pickup: 'airportPickup', accommodation: 'accommodation', transport: 'transportation' };

const fail = (res, status, detail) => res.status(status).json({ success: false, detail });
const isManager = (user) => user.role === 'admin' && (!user.staffRole || user.staffRole === 'student_service');
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

exports.requireAccess = (req, res, next) => {
  if (req.user.role === 'agent' || isManager(req.user)) return next();
  return fail(res, 403, 'Student service is for the Student Service team and agents.');
};

// The student if this user may work with them, or null
const findStudent = async (id, user) => {
  if (!isUuid(id)) return null;
  const student = await Student.findByPk(id);
  if (!student) return null;
  if (user.role === 'agent' && String(student.agentId) !== String(user.id)) return null;
  return student;
};

// The newest application that has arrival details from the visa pipeline
const arrivalApplication = (applications) => applications
  .filter((a) => a.arrivalDate || a.arrivalServices || a.arrivalTicket)
  .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))[0] || null;

const partOf = (record, application, key) => {
  if (record) return { needed: false, status: 'requested', ...(record[key] || {}) };
  return { needed: Boolean(application?.arrivalServices?.[PIPELINE_KEYS[key]]), status: 'requested' };
};

// One list row. Until the team saves a record, it shows what the visa pipeline already holds.
const toRow = (student, record, application) => ({
  studentId: student.id,
  name: student.name,
  email: student.email,
  phone: student.phone,
  ownerName: student.agent ? student.agent.agencyName || student.agent.name : null,
  arrivalDate: (record ? record.arrivalDate : application?.arrivalDate) || '',
  arrivalTime: (record ? record.arrivalTime : application?.arrivalTime) || '',
  flightNumber: (record ? record.flightNumber : application?.arrivalFlightNumber) || '',
  airport: (record ? record.airport : application?.arrivalAirport) || '',
  requestNotes: record?.requestNotes || '',
  pickup: partOf(record, application, 'pickup'),
  accommodation: partOf(record, application, 'accommodation'),
  transport: partOf(record, application, 'transport'),
  hasTicket: Boolean(application?.arrivalTicket),
  saved: Boolean(record)
});

const agentInclude = { model: User, as: 'agent', attributes: ['id', 'name', 'agencyName'] };

const loadApplications = (studentIds) => Application.findAll({
  where: {
    studentId: { [Op.in]: studentIds },
    [Op.or]: [
      { arrivalDate: { [Op.ne]: null } },
      { arrivalServices: { [Op.ne]: null } },
      { arrivalTicket: { [Op.ne]: null } }
    ]
  }
});

// @route GET /api/student-services - students with a service record or arrival details
exports.list = async (req, res) => {
  try {
    const own = req.user.role === 'agent' ? { agentId: req.user.id } : {};
    const students = await Student.findAll({ where: own, include: [agentInclude] });
    if (students.length === 0) return res.json({ rows: [], canManage: isManager(req.user) });

    const ids = students.map((s) => s.id);
    const [records, applications] = await Promise.all([
      StudentServiceRecord.findAll({ where: { studentId: { [Op.in]: ids } } }),
      loadApplications(ids)
    ]);
    const recordBy = new Map(records.map((r) => [String(r.studentId), r]));
    const rows = students
      .map((student) => {
        const record = recordBy.get(String(student.id));
        const application = arrivalApplication(applications.filter((a) => String(a.studentId) === String(student.id)));
        return record || application ? toRow(student, record, application) : null;
      })
      .filter(Boolean)
      // Soonest arrival first; students without a date last
      .sort((a, b) => (a.arrivalDate || '9999').localeCompare(b.arrivalDate || '9999') || String(a.name).localeCompare(String(b.name)));

    res.json({ rows, canManage: isManager(req.user) });
  } catch (error) {
    console.error('Student service list error:', error);
    fail(res, 500, 'Server error');
  }
};

// @route GET /api/student-services/students?search= - pick a student to add
exports.searchStudents = async (req, res) => {
  try {
    const where = req.user.role === 'agent' ? { agentId: req.user.id } : {};
    const search = text(req.query.search, 100).replace(/[\\%_]/g, (ch) => `\\${ch}`);
    if (search) {
      where[Op.or] = [{ name: { [Op.iLike]: `%${search}%` } }, { email: { [Op.iLike]: `%${search}%` } }];
    }
    const students = await Student.findAll({ where, include: [agentInclude], order: [['name', 'ASC']], limit: 20 });
    res.json(students.map((s) => ({
      studentId: s.id,
      name: s.name,
      email: s.email,
      ownerName: s.agent ? s.agent.agencyName || s.agent.name : null
    })));
  } catch (error) {
    console.error('Student service search error:', error);
    fail(res, 500, 'Server error');
  }
};

// Tell the team about a request, or the student's agent / counsellor about an arrangement
const notify = async (user, student) => {
  const name = student.name || 'A student';
  let recipients = [];
  let title;
  if (user.role === 'agent') {
    title = 'Student service request';
    let team = await User.findAll({ where: { role: 'admin', status: 'active', staffRole: 'student_service' }, attributes: ['id'] });
    // Until the team has accounts, the super admin hears about it
    if (team.length === 0) team = await User.findAll({ where: { role: 'admin', status: 'active', staffRole: null }, attributes: ['id'] });
    recipients = team.map((u) => u.id);
  } else if (String(student.agentId) !== String(user.id)) {
    title = 'Student service updated';
    recipients = [student.agentId];
  }
  for (const recipient of recipients) {
    await createNotification({
      recipient,
      title,
      message: `${name}: arrival and student service details were ${user.role === 'agent' ? 'submitted' : 'updated'}.`,
      type: 'info',
      relatedId: student.id,
      relatedModel: 'StudentService'
    });
  }
};

// @route PUT /api/student-services/:studentId - create or update
exports.save = async (req, res) => {
  try {
    const student = await findStudent(req.params.studentId, req.user);
    if (!student) return fail(res, 404, 'Student not found');

    const body = req.body || {};
    const manager = isManager(req.user);
    const record = await StudentServiceRecord.findOne({ where: { studentId: student.id } });
    const application = arrivalApplication(await loadApplications([student.id]));
    const current = toRow(student, record, application);

    const next = {
      arrivalDate: current.arrivalDate,
      arrivalTime: current.arrivalTime,
      flightNumber: current.flightNumber,
      airport: current.airport,
      requestNotes: current.requestNotes
    };
    const limits = { arrivalDate: 10, arrivalTime: 5, flightNumber: 40, airport: 120, requestNotes: 1000 };
    Object.entries(limits).forEach(([key, max]) => {
      if (body[key] !== undefined) next[key] = text(body[key], max);
    });
    if (next.arrivalDate && !isDate(next.arrivalDate)) return fail(res, 400, 'The arrival date is not a valid date.');
    if (next.arrivalTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(next.arrivalTime)) {
      return fail(res, 400, 'The arrival time must be in HH:MM format.');
    }

    for (const [key, { statuses, fields }] of Object.entries(PARTS)) {
      const input = body[key] && typeof body[key] === 'object' ? body[key] : {};
      const part = { ...current[key] };
      if (input.needed !== undefined) {
        // Once the team has started arranging something, only they can cancel it
        if (!manager && part.needed && !input.needed && part.status !== 'requested') {
          return fail(res, 400, `The ${key} is already being arranged. Contact the Student Service team to cancel it.`);
        }
        part.needed = Boolean(input.needed);
      }
      // Status and arrangement details are the team's; an agent's values are ignored
      if (manager) {
        if (input.status !== undefined) {
          if (!statuses.includes(input.status)) return fail(res, 400, `Invalid ${key} status.`);
          part.status = input.status;
        }
        for (const [field, max] of Object.entries(fields)) {
          if (input[field] === undefined) continue;
          part[field] = text(input[field], max);
          if (DATE_FIELDS.includes(field) && part[field] && !isDate(part[field])) {
            return fail(res, 400, `The ${key} date is not a valid date.`);
          }
        }
      }
      next[key] = part;
    }

    const values = { ...next, arrivalDate: next.arrivalDate || null };
    const saved = record
      ? await record.update(values)
      : await StudentServiceRecord.create({ studentId: student.id, ...values });

    await notify(req.user, student);
    res.json(toRow(student, saved, application));
  } catch (error) {
    console.error('Student service save error:', error);
    fail(res, 500, 'Server error');
  }
};

// @route GET /api/student-services/:studentId/ticket - the flight ticket uploaded in the visa pipeline
exports.downloadTicket = async (req, res) => {
  try {
    const student = await findStudent(req.params.studentId, req.user);
    if (!student) return fail(res, 404, 'Student not found');
    const ticket = (await loadApplications([student.id]))
      .filter((a) => a.arrivalTicket)
      .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))[0]?.arrivalTicket;
    if (!ticket) return fail(res, 404, 'No flight ticket has been uploaded.');

    const { data, contentType } = await getObject(ticket.fileUrl);
    res.setHeader('Content-Type', ticket.contentType || contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${String(ticket.fileName || 'ticket').replace(/["\r\n]/g, '')}"`);
    res.send(Buffer.from(data));
  } catch (error) {
    console.error('Student service ticket error:', error);
    fail(res, 500, 'Server error');
  }
};
