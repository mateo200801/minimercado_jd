const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { signSession, verifyToken, validBusinessPassword, MENSAJE_CONTRASENA_NEGOCIO } = require('../config/security');

const alcance = 'recuperacion-cajero';
const invalido = res => res.status(400).json({
    success: false,
    message: 'El código no coincide, venció o ya se usó. Pide uno nuevo al administrador del negocio.'
});

async function emitirCodigo(req, res) {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) {
        return res.status(400).json({ success: false, message: 'El vendedor no es válido.' });
    }

    const [[cuenta]] = await db.execute(`
        SELECT u.id_usuario, u.usuario, u.version_sesion, n.slug, n.version_sesion AS version_negocio
        FROM usuarios u JOIN negocios n ON n.id_negocio = u.id_negocio
        WHERE u.id_negocio = ? AND u.id_usuario = ? AND u.id_rol = 2 AND u.activo = 1 AND n.estado = 'Activo'
    `, [req.usuario.id_negocio, id]);
    if (!cuenta) {
        return res.status(404).json({ success: false, message: 'No se encontró un vendedor activo.' });
    }

    const codigo = signSession(alcance, {
        vendedor: id, negocio: req.usuario.id_negocio, versionUsuario: cuenta.version_sesion,
        versionNegocio: cuenta.version_negocio, slug: cuenta.slug, usuario: cuenta.usuario
    }, '15m');
    res.json({ success: true, codigo, slug: cuenta.slug, usuario: cuenta.usuario, minutos: 15 });
}

async function recuperarContrasena(req, res) {
    const { slug, usuario, codigo, contrasena } = req.body || {};
    if (typeof slug !== 'string' || !slug.trim() || slug.length > 100 ||
        typeof usuario !== 'string' || !usuario.trim() || usuario.length > 50 ||
        typeof codigo !== 'string' || !codigo.trim() || codigo.length > 2048) {
        return invalido(res);
    }
    if (!validBusinessPassword(contrasena)) {
        return res.status(400).json({ success: false, message: MENSAJE_CONTRASENA_NEGOCIO });
    }

    let datos;
    try {
        datos = verifyToken(alcance, codigo.trim());
    } catch {
        return invalido(res);
    }
    if (datos.slug !== slug.trim() || datos.usuario !== usuario.trim()) return invalido(res);

    const hash = await bcrypt.hash(contrasena, 12);
    if (datos.exp <= Math.floor(Date.now() / 1000)) return invalido(res);

    const [resultado] = await db.execute(`
        UPDATE usuarios u JOIN negocios n ON n.id_negocio = u.id_negocio
        SET u.contrasena = ?, u.version_sesion = u.version_sesion + 1
        WHERE u.id_usuario = ? AND u.id_negocio = ? AND u.version_sesion = ?
          AND n.version_sesion = ? AND n.estado = 'Activo'
          AND BINARY u.usuario = ? AND BINARY n.slug = ?
          AND u.id_rol = 2 AND u.activo = 1
    `, [hash, datos.vendedor, datos.negocio, datos.versionUsuario, datos.versionNegocio, datos.usuario, datos.slug]);

    if (resultado.affectedRows !== 1) return invalido(res);
    res.json({ success: true, message: 'Contraseña actualizada. Ya puedes iniciar sesión.' });
}

module.exports = { emitirCodigo, recuperarContrasena };
