require('dotenv').config({ quiet: true });
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: Number(process.env.DB_PORT || 3306),
    timezone: '-05:00',
    ...(process.env.DB_SSL === 'required' ? { ssl: { rejectUnauthorized: false } } : {}),
    connectTimeout: 5000,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 50
});

pool.on('connection', connection => {
    connection.query("SET time_zone = '-05:00'");
});

module.exports = pool;
