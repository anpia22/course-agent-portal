const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

// A reusable email to students. Subject and body may hold placeholders such as {{student_name}}.
const EmailTemplate = sequelize.define('EmailTemplate', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  name: { type: DataTypes.STRING(100), allowNull: false },
  subject: { type: DataTypes.STRING(200), allowNull: false },
  body: { type: DataTypes.TEXT, allowNull: false },
  createdBy: { type: DataTypes.UUID, allowNull: true }
}, { timestamps: true, tableName: 'EmailTemplates' });

module.exports = EmailTemplate;
