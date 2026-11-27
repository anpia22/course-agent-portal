const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

// A how-to video shown in the Knowledge Center. Only the link is kept; the video is hosted elsewhere.
const KnowledgeVideo = sequelize.define('KnowledgeVideo', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  title: { type: DataTypes.STRING(150), allowNull: false },
  url: { type: DataTypes.STRING(500), allowNull: false },
  // The guide section it sits beside ("guide-id:section"); empty means it belongs to none
  section: { type: DataTypes.STRING(120), allowNull: true },
  // Who sees it: 'all', 'staff' or 'agent'
  audience: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'all' }
}, { timestamps: true, tableName: 'KnowledgeVideos' });

module.exports = KnowledgeVideo;
