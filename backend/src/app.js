const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const db = require('./config/db');
const rateLimit = require('./middlewares/rateLimit');
const { notFound, errorHandler } = require('./middlewares/errorHandler');
const rutasAPI = require('./routes/indexRoutes');
const platformRoutes = require('./routes/platformRoutes');

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY_HOPS) app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS));

const origins = new Set((process.env.CORS_ORIGINS || '').split(',').map(origin => origin.trim()).filter(Boolean));
if (process.env.NODE_ENV !== 'production') {
    origins.add('http://localhost:5173');
    origins.add('http://127.0.0.1:5173');
}

app.use(helmet());
app.use((req, res, next) => {
    const origin = req.get('Origin');
    if (origin && !origins.has(origin)) {
        return res.status(403).json({ success: false, message: 'Origen no autorizado.' });
    }
    next();
});
app.use(cors({
    origin: [...origins],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '128kb' }));

app.get('/', (_req, res) => res.json({ success: true, message: 'API Minimercado JD' }));
app.get('/api/health', async (_req, res) => {
    try {
        await db.query({ sql: 'SELECT 1', timeout: 3000 });
        res.json({ success: true, timestamp: new Date().toISOString() });
    } catch {
        res.status(503).json({ success: false, message: 'Servicio temporalmente no disponible.' });
    }
});

app.use('/api', rateLimit(900, 60_000), (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});
app.use('/api/plataforma', platformRoutes);
app.use('/api', rutasAPI);
app.use(notFound);
app.use(errorHandler);

module.exports = app;
