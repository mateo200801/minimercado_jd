const { isIP } = require('node:net');

function rateLimit(max, windowMs) {
    const windows = new Map();
    let nextSweep = 0;
    return (req, res, next) => {
        const now = Date.now();
        if (now >= nextSweep) {
            for (const [address, entry] of windows) {
                if (entry.until <= now) windows.delete(address);
            }
            nextSweep = now + windowMs;
        }

        const railwayIp = process.env.RAILWAY_ENVIRONMENT_ID && req.get('X-Railway-Edge')
            ? req.get('X-Real-IP') : '';
        const address = isIP(railwayIp || '') ? railwayIp : req.ip;
        let entry = windows.get(address);
        if (!entry || entry.until <= now) {
            if (!entry && windows.size >= 20000) {
                return res.status(503).json({ success: false, message: 'Servicio ocupado. Intenta más tarde.' });
            }
            entry = { count: 0, until: now + windowMs };
            windows.set(address, entry);
        }

        if (++entry.count > max) {
            res.set('Retry-After', String(Math.ceil((entry.until - now) / 1000)));
            return res.status(429).json({ success: false, message: 'Demasiadas solicitudes. Intenta más tarde.' });
        }
        next();
    };
}

module.exports = rateLimit;
