const { createHmac, randomBytes } = require('node:crypto');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { validBusinessPassword, MENSAJE_CONTRASENA_NEGOCIO } = require('../config/security');

const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const invalido = res => res.status(400).json({
    success: false,
    message: 'No pudimos validar el código. Revisa el identificador y el usuario. Si generaron otro código o pasó el tiempo, pide uno nuevo.'
});

const cuentasConCodigo = `
    usuarios u
    JOIN negocios n ON n.id_negocio = u.id_negocio
    JOIN codigos_recuperacion r ON r.id_negocio = u.id_negocio AND r.id_usuario = u.id_usuario
`;
const codigoVigente = `
    (n.slug = ? OR n.slug_anterior = ?) AND u.usuario = ? AND r.codigo_hash = ?
    AND r.vence > UTC_TIMESTAMP(3)
    AND u.version_sesion = r.version_usuario AND n.version_sesion = r.version_negocio
    AND u.id_rol = 2 AND u.activo = 1 AND n.estado = 'Activo'
`;

function huella(codigo) {
    return createHmac('sha256', process.env.JWT_SECRET).update('recuperacion-cajero:' + codigo).digest();
}

async function emitirCodigo(req, res) {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) {
        return res.status(400).json({ success: false, message: 'El vendedor no es válido.' });
    }

    const negocio = req.usuario.id_negocio;
    const [[cuenta]] = await db.execute(`
        SELECT u.usuario, u.version_sesion, n.slug, n.sede, n.nombre, n.version_sesion AS version_negocio
        FROM usuarios u JOIN negocios n ON n.id_negocio = u.id_negocio
        WHERE u.id_negocio = ? AND u.id_usuario = ? AND u.id_rol = 2 AND u.activo = 1 AND n.estado = 'Activo'
    `, [negocio, id]);
    if (!cuenta) {
        return res.status(404).json({ success: false, message: 'No se encontró un vendedor activo.' });
    }

    const codigo = Array.from(randomBytes(8), byte => alfabeto[byte % alfabeto.length]).join('');
    const hash = huella(codigo);
    await db.execute(`
        INSERT INTO codigos_recuperacion (id_negocio, id_usuario, codigo_hash, version_usuario, version_negocio, vence)
        VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3) + INTERVAL 15 MINUTE)
        ON DUPLICATE KEY UPDATE codigo_hash = ?, version_usuario = ?, version_negocio = ?,
            vence = UTC_TIMESTAMP(3) + INTERVAL 15 MINUTE
    `, [negocio, id, hash, cuenta.version_sesion, cuenta.version_negocio, hash, cuenta.version_sesion, cuenta.version_negocio]);
    res.json({ success: true, codigo: codigo.slice(0, 4) + '-' + codigo.slice(4),
        slug: cuenta.slug, sede: cuenta.sede || 'Principal', nombre: cuenta.nombre,
        usuario: cuenta.usuario, minutos: 15 });
}

async function recuperarContrasena(req, res) {
    const { slug, usuario, codigo, contrasena } = req.body || {};
    if (typeof slug !== 'string' || !slug.trim() || slug.length > 100 ||
        typeof usuario !== 'string' || !usuario.trim() || usuario.length > 50) {
        return invalido(res);
    }

    const limpio = typeof codigo === 'string' && codigo.length <= 64 ?
        codigo.replace(/[\s-]/g, '').toUpperCase() : '';
    if (limpio.length !== 8 || [...limpio].some(letra => !alfabeto.includes(letra))) {
        return res.status(400).json({ success: false, message: 'Ingresa un código nuevo de 8 caracteres generado en Gestión de Personal.' });
    }
    if (!validBusinessPassword(contrasena)) {
        return res.status(400).json({ success: false, message: MENSAJE_CONTRASENA_NEGOCIO });
    }

    const datos = [slug.trim(), slug.trim(), usuario.trim(), huella(limpio)];
    const [[vigente]] = await db.execute(
        `SELECT 1 AS vigente FROM ${cuentasConCodigo} WHERE ${codigoVigente} LIMIT 1`, datos);
    if (!vigente) return invalido(res);

    const hash = await bcrypt.hash(contrasena, 12);
    const [resultado] = await db.execute(`
        UPDATE ${cuentasConCodigo}
        SET u.contrasena = ?, u.version_sesion = u.version_sesion + 1
        WHERE ${codigoVigente}
    `, [hash, ...datos]);
    if (resultado.affectedRows !== 1) return invalido(res);
    res.json({ success: true, message: 'Contraseña actualizada. Ya puedes iniciar sesión.' });
}

module.exports = { emitirCodigo, recuperarContrasena };
