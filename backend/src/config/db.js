const mysql = require('mysql2/promise');
require('dotenv').config();

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT||3306,
    timezone: '-05:00',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// Garantizar que toda sesión MySQL opere en hora de Colombia (UTC-5)
pool.on('connection', (connection) => {
    connection.query("SET time_zone = '-05:00'");
});

(async () => {
    try {
        const connection = await pool.getConnection();
        await connection.query("SET time_zone = '-05:00'");
        console.log("Conexión exitosa a la base de datos");
        connection.release();
    }
    catch (error) {
        console.error("Error connecting to the database:", error);
        console.error(error.message);
        process.exit(1);
    }
})();

module.exports = pool;
