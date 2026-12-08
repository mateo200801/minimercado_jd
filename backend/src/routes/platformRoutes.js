const { Router } = require('express');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { signSession, verifySession } = require('../config/security');
const rateLimit = require('../middlewares/rateLimit');

const router = Router();
const states = ['Pendiente', 'Activo', 'Suspendido'];
const invalidCredentials = 'Usuario o contraseña incorrectos.';
const dummyHash = bcrypt.hashSync('sesion-inexistente', 12);

router.post('/login', rateLimit(10, 15 * 60_000), async (req, res) => {
    const { usuario, contrasena } = req.body || {};
    if (typeof usuario !== 'string' || !usuario.trim() || usuario.length > 50 ||
        typeof contrasena !== 'string' || !contrasena || Buffer.byteLength(contrasena) > 72) {
        return res.status(400).json({ success: false, message: 'Ingresa el usuario y la contraseña.' });
    }
    const [[account]] = await db.execute(`
        SELECT id_administrador, usuario, contrasena, activo
        FROM administradores_plataforma WHERE usuario = ?`, [usuario.trim()]);
    const valid = await bcrypt.compare(contrasena, account?.contrasena || dummyHash);
    if (!valid || !account?.activo) {
        return res.status(401).json({ success: false, message: invalidCredentials });
    }
    const token = signSession('plataforma', { sub: String(account.id_administrador) });
    res.json({ success: true, token, usuario: account.usuario });
});

router.use(async (req, res, next) => {
    let identity;
    try {
        identity = verifySession('plataforma', req);
        if (!/^[1-9]\d{0,9}$/.test(identity.sub)) throw new Error();
    } catch {
        return res.status(401).json({ success: false, message: 'Inicia sesión en el panel de plataforma.' });
    }

    const [[account]] = await db.execute(`
        SELECT id_administrador FROM administradores_plataforma WHERE id_administrador = ? AND activo = 1
    `, [identity.sub]);
    if (!account) return res.status(401).json({ success: false, message: 'La sesión de plataforma ya no es válida.' });
    req.platformAdmin = account.id_administrador;
    next();
});

router.get('/negocios', async (req, res) => {
    const { estado, q = '', pagina = '1' } = req.query;
    if ((estado !== undefined && !states.includes(estado)) || typeof q !== 'string' ||
        q.length > 150 || typeof pagina !== 'string' || !/^[1-9]\d{0,5}$/.test(pagina)) {
        return res.status(400).json({ success: false, message: 'El filtro no es válido.' });
    }
    const term = q.trim();
    const page = Number(pagina);
    const clauses = ['n.eliminado_en IS NULL'];
    const params = [];
    if (estado) {
        clauses.push('n.estado = ?');
        params.push(estado);
    }
    if (term) {
        clauses.push('(LOCATE(?, n.nombre) > 0 OR LOCATE(?, n.sede) > 0 OR LOCATE(?, n.slug) > 0 OR CAST(n.id_negocio AS CHAR) = ?)');
        params.push(term, term, term, term);
    }
    const where = 'WHERE ' + clauses.join(' AND ');
    const [negocios] = await db.execute(`
        SELECT n.id_negocio, n.nombre, n.slug, n.sede, n.estado, n.fecha_registro,
            (SELECT u.nombre FROM usuarios u WHERE u.id_negocio = n.id_negocio AND u.id_rol = 1
                ORDER BY u.id_usuario LIMIT 1) AS propietario,
            (SELECT COUNT(*) FROM usuarios u WHERE u.id_negocio = n.id_negocio) AS usuarios
        FROM negocios n ${where}
        ORDER BY n.id_negocio DESC LIMIT 25 OFFSET ?
    `, [...params, (page - 1) * 25]);
    const [[{ total }]] = await db.execute(`SELECT COUNT(*) AS total FROM negocios n ${where}`, params);
    res.json({ success: true, negocios, total, pagina: page });
});

router.get('/resumen', async (_req, res) => {
    const [rows] = await db.execute('SELECT estado, COUNT(*) AS cantidad FROM negocios WHERE eliminado_en IS NULL GROUP BY estado');
    const [[{ usuarios }]] = await db.execute(`
        SELECT COUNT(*) AS usuarios FROM usuarios u
        JOIN negocios n ON n.id_negocio = u.id_negocio WHERE n.eliminado_en IS NULL
    `);
    const porEstado = Object.fromEntries(states.map(state => [state, 0]));
    for (const row of rows) porEstado[row.estado] = Number(row.cantidad);
    const total = Object.values(porEstado).reduce((sum, count) => sum + count, 0);
    res.json({ success: true, total, porEstado, usuarios, estado: 'Operativa' });
});

router.patch('/negocios/:id/estado', rateLimit(40, 60_000), async (req, res) => {
    const { id } = req.params;
    const { estado, estadoAnterior } = req.body || {};
    const transition = (estado === 'Activo' && ['Pendiente', 'Suspendido'].includes(estadoAnterior)) ||
        (estado === 'Suspendido' && estadoAnterior === 'Activo');
    if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647 || !transition) {
        return res.status(400).json({ success: false, message: 'El cambio de estado no es válido.' });
    }
    const [result] = await db.execute(`
        UPDATE negocios SET estado = ?, version_sesion = version_sesion + 1
        WHERE id_negocio = ? AND estado = ? AND eliminado_en IS NULL
    `, [estado, id, estadoAnterior]);
    if (!result.affectedRows) {
        return res.status(409).json({ success: false, message: 'El estado cambió. Actualiza el listado e inténtalo otra vez.' });
    }
    console.info('[Plataforma] Estado actualizado', { administrador: req.platformAdmin, negocio: Number(id), estado });
    res.json({ success: true, estado });
});

router.delete('/negocios/:id', rateLimit(40, 60_000), async (req, res) => {
    const { id } = req.params;
    if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) {
        return res.status(400).json({ success: false, message: 'El negocio no es válido.' });
    }

    const [result] = await db.execute(`
        UPDATE negocios SET eliminado_en = UTC_TIMESTAMP(3), version_sesion = version_sesion + 1
        WHERE id_negocio = ? AND estado = 'Suspendido' AND eliminado_en IS NULL
    `, [id]);
    if (!result.affectedRows) {
        return res.status(409).json({ success: false, message: 'Solo puedes eliminar un negocio suspendido que siga en la lista.' });
    }

    console.info('[Plataforma] Negocio retirado del listado', { administrador: req.platformAdmin, negocio: Number(id) });
    res.json({ success: true });
});

module.exports = router;
