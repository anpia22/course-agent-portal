const { Sequelize } = require('sequelize');

// No built-in credentials: the database name, user and password come from the environment.
// DB_SSL=true turns on TLS to the database (needed by most hosted PostgreSQL services); set
// DB_SSL_REJECT_UNAUTHORIZED=false only for providers with a self-signed certificate.
const useSsl = process.env.DB_SSL === 'true' || Boolean(process.env.DATABASE_URL && process.env.DB_SSL !== 'false');

const dialectOptions = useSsl
  ? { ssl: { require: true, rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' } }
  : {};

const sequelize = process.env.DATABASE_URL
  ? new Sequelize(process.env.DATABASE_URL, {
      dialect: 'postgres',
      logging: process.env.DB_LOGGING === 'true' ? console.log : false,
      dialectOptions,
      pool: {
        max: 10,
        min: 0,
        acquire: 30000,
        idle: 10000
      }
    })
  : new Sequelize(
      process.env.DB_NAME || 'agent_portal',
      process.env.DB_USER || 'postgres',
      process.env.DB_PASSWORD,
      {
        host: process.env.DB_HOST || 'localhost',
        port: process.env.DB_PORT || 5432,
        dialect: 'postgres',
        logging: process.env.DB_LOGGING === 'true' ? console.log : false,
        dialectOptions,
        pool: {
          max: 10,
          min: 0,
          acquire: 30000,
          idle: 10000
        }
      }
    );

const connectDB = async () => {
  try {
    await sequelize.authenticate();
    if (process.env.DATABASE_URL) {
      console.log('✅ PostgreSQL Connected via DATABASE_URL');
    } else {
      console.log(`✅ PostgreSQL Connected: ${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME || 'agent_portal'}`);
    }
    return sequelize;
  } catch (error) {
    console.error(`❌ PostgreSQL Connection Error: ${error.message}`);
    process.exit(1);
  }
};

module.exports = {
  sequelize,
  Sequelize,
  connectDB
};
