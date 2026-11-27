const { Op } = require('sequelize');
const { Student, User, Application, University } = require('../models');
const { scopeWhereToAgents } = require('../utils/agentScope');
const { STAGES, STAGE_LABELS, INACTIVE_APPLICATION_STATUSES } = require('../utils/visaPipeline');

// Counts of students and applications. Super admin and Head of Admission see everything; an Account
// Manager sees their own agents and their own direct students. No money or commission figures.

const fail = (res, status, detail) => res.status(status).json({ success: false, detail });

// "YYYY-MM-DD" at the start or end of that day (server time); undefined when empty, null when invalid
const parseDay = (value, endOfDay) => {
  if (!value) return undefined;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}`);
  return Number.isNaN(date.getTime()) ? null : date;
};

// Adds rows into a map of totals keyed by id
const bucket = (map, key, seed) => {
  if (!map.has(key)) map.set(key, seed());
  return map.get(key);
};

// @route GET /api/reports?from=YYYY-MM-DD&to=YYYY-MM-DD
// Students and applications are each filtered by the date they were created.
exports.getReport = async (req, res) => {
  try {
    const from = parseDay(req.query.from, false);
    const to = parseDay(req.query.to, true);
    if (from === null || to === null) return fail(res, 400, 'Dates must be in YYYY-MM-DD format.');
    if (from && to && from > to) return fail(res, 400, 'The "from" date is after the "to" date.');

    const created = {};
    if (from) created[Op.gte] = from;
    if (to) created[Op.lte] = to;
    const dated = from || to ? { createdAt: created } : {};

    const studentWhere = await scopeWhereToAgents({ ...dated }, req.user);
    const applicationWhere = await scopeWhereToAgents({ ...dated }, req.user);

    const [students, allApplications] = await Promise.all([
      Student.findAll({ where: studentWhere, attributes: ['id', 'name', 'email', 'phone', 'agentId', 'customFields', 'createdAt'], order: [['createdAt', 'DESC']] }),
      Application.findAll({ where: applicationWhere, attributes: ['id', 'studentId', 'agentId', 'universityId', 'courseName', 'status', 'pipelineStage', 'createdAt'] })
    ]);
    // Drafts, rejected and withdrawn applications are left out of every count
    const applications = allApplications.filter((a) => !INACTIVE_APPLICATION_STATUSES.includes(a.status));

    const [users, universities] = await Promise.all([
      User.findAll({ attributes: ['id', 'name', 'agencyName', 'role', 'staffRole', 'accountManagerId'] }),
      University.findAll({ attributes: ['id', 'name'] })
    ]);
    const userBy = new Map(users.map((u) => [String(u.id), u]));
    const universityBy = new Map(universities.map((u) => [String(u.id), u.name]));
    const nameOf = (user) => (user ? (user.role === 'agent' ? user.agencyName || user.name : user.name) : 'Unknown');
    // The staff member responsible: an agent's Account Manager, or the staff member who owns a direct student
    const staffOf = (owner) => {
      if (!owner) return null;
      if (owner.role === 'admin') return owner;
      return userBy.get(String(owner.accountManagerId)) || null;
    };

    const byAgent = new Map();
    const byStaff = new Map();
    const staffRow = (staff) => bucket(byStaff, staff ? String(staff.id) : 'none', () => ({
      name: staff ? staff.name : 'No Account Manager', directStudents: 0, agentStudents: 0, applications: 0
    }));
    const agentRow = (owner) => bucket(byAgent, String(owner.id), () => ({ name: nameOf(owner), students: 0, applications: 0 }));

    for (const student of students) {
      const owner = userBy.get(String(student.agentId));
      const isAgent = owner?.role === 'agent';
      if (isAgent) agentRow(owner).students += 1;
      const row = staffRow(staffOf(owner));
      if (isAgent) row.agentStudents += 1;
      else row.directStudents += 1;
    }

    const byUniversity = new Map();
    const stageCounts = new Map();
    for (const application of applications) {
      const owner = userBy.get(String(application.agentId));
      if (owner?.role === 'agent') agentRow(owner).applications += 1;
      staffRow(staffOf(owner)).applications += 1;
      const university = bucket(byUniversity, String(application.universityId), () => ({
        name: universityBy.get(String(application.universityId)) || 'Unknown', ids: new Set(), applications: 0
      }));
      university.applications += 1;
      university.ids.add(String(application.studentId));
      const stage = application.pipelineStage || 'Application';
      stageCounts.set(stage, (stageCounts.get(stage) || 0) + 1);
    }

    // Detail for export: one line per application, and one for a student who has none in this period
    const applicationsBy = new Map();
    applications.forEach((a) => bucket(applicationsBy, String(a.studentId), () => []).push(a));
    const details = students.flatMap((student) => {
      const owner = userBy.get(String(student.agentId));
      const staff = staffOf(owner);
      const base = {
        registered: student.createdAt,
        student: student.name || '',
        email: student.email || '',
        phone: student.phone || '',
        source: student.customFields?.registrationSource === 'student_link' ? 'Registration link' : 'Added in portal',
        agent: owner?.role === 'agent' ? nameOf(owner) : '',
        staff: staff ? staff.name : ''
      };
      const own = applicationsBy.get(String(student.id)) || [];
      if (own.length === 0) return [{ ...base, university: '', course: '', stage: '' }];
      return own.map((a) => ({
        ...base,
        university: universityBy.get(String(a.universityId)) || '',
        course: a.courseName || '',
        stage: STAGE_LABELS[a.pipelineStage || 'Application'] || a.pipelineStage
      }));
    });

    const sorted = (map, size) => [...map.values()].sort((a, b) => size(b) - size(a) || a.name.localeCompare(b.name));
    res.json({
      totals: { students: students.length, applications: applications.length },
      byAgent: sorted(byAgent, (r) => r.students + r.applications),
      byStaff: sorted(byStaff, (r) => r.directStudents + r.agentStudents + r.applications),
      byUniversity: sorted(byUniversity, (r) => r.applications).map(({ name, ids, applications: count }) => ({ name, students: ids.size, applications: count })),
      byStage: STAGES.filter((s) => stageCounts.has(s)).map((s) => ({ name: STAGE_LABELS[s], applications: stageCounts.get(s) })),
      details
    });
  } catch (error) {
    console.error('Report error:', error);
    fail(res, 500, 'Server error');
  }
};
