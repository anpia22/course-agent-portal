const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

// Record of an email a staff member sent to a student from the portal
const StudentEmail = sequelize.define('StudentEmail', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  studentId: { type: DataTypes.UUID, allowNull: false },
  sentBy: { type: DataTypes.UUID, allowNull: false },
  sentByName: { type: DataTypes.STRING(100), allowNull: false },
  toEmail: { type: DataTypes.STRING, allowNull: false },
  subject: { type: DataTypes.STRING(200), allowNull: false },
  body: { type: DataTypes.TEXT, allowNull: false }
}, { timestamps: true, tableName: 'StudentEmails', indexes: [{ fields: ['studentId'] }] });

module.exports = StudentEmail;
