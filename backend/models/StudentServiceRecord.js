const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

// Student service for one student: arrival, airport pickup, accommodation and transport.
// Each part is { needed, status, ...details } (see studentServiceController).
const StudentServiceRecord = sequelize.define('StudentServiceRecord', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  studentId: { type: DataTypes.UUID, allowNull: false },
  arrivalDate: { type: DataTypes.DATEONLY, allowNull: true },
  arrivalTime: { type: DataTypes.STRING(5), allowNull: true },
  flightNumber: { type: DataTypes.STRING(40), allowNull: true },
  airport: { type: DataTypes.STRING(120), allowNull: true },
  // What the agent (or whoever asked) wants the team to know
  requestNotes: { type: DataTypes.TEXT, allowNull: true },
  pickup: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
  accommodation: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
  transport: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} }
}, {
  timestamps: true,
  tableName: 'StudentServiceRecords',
  indexes: [{ unique: true, fields: ['studentId'] }]
});

module.exports = StudentServiceRecord;
