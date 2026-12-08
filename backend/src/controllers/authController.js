
const db = require('../config/db');
const { createHash, randomBytes } = require('node:crypto');
const { signSession, validBusinessPassword, MENSAJE_CONTRASENA_NEGOCIO } = require('../config/security');
const bcrypt = require('bcryptjs');

const modulosDisponibles = [
    'dashboard',
    'pos',
    'inventario',
    'historial',
    'corte'
];

const permisosPredeterminados = [
    'pos',
    'inventario',
    'historial'
];

const normalizarTexto = (texto) => {
    return String(texto || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
};

const crearSlugLegible = (negocio, sede) => {
    const ubicacion = sede.toLowerCase() === 'principal' ? '' : ' ' + sede;
    return (negocio + ubicacion)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 90)
        .replace(/-+$/g, '') || 'negocio';
};

const obtenerIdNegocio = (req) => {
    const id = Number(req.usuario?.id_negocio);
    return Number.isInteger(id) && id > 0 ? id : null;
};

const validarPermisos = (permisos, predeterminados = []) => {
    if (permisos === undefined) {
        return [...predeterminados];
    }

    if (!Array.isArray(permisos)) {
        return null;
    }

    if (
        permisos.some(
            modulo =>
                typeof modulo !== 'string' ||
                !modulosDisponibles.includes(modulo)
        )
    ) {
        return null;
    }

    return [...new Set(permisos)];
};

// Obtener usuarios exclusivamente del negocio de la sesión.
const obtenerUsuarios = async (req, res, next) => {
    try {
        const idNegocio = obtenerIdNegocio(req);

        if (!idNegocio) {
            return res.status(401).json({
                success: false,
                message: 'La sesión no tiene un negocio asociado.'
            });
        }

        const [rows] = await db.query(`
            SELECT
                u.id_usuario,
                u.nombre,
                u.usuario,
                u.id_rol,
                u.activo,
                CASE
                    WHEN u.id_rol = 1 THEN 'ADMIN'
                    ELSE 'CAJERO'
                END AS rol,
                COALESCE(
                    GROUP_CONCAT(
                        DISTINCT CASE
                            WHEN p.habilitado = 1 THEN p.modulo
                        END
                    ),
                    ''
                ) AS permisos
            FROM usuarios u
            LEFT JOIN permisos_usuario p
                ON u.id_usuario = p.id_usuario
            WHERE u.id_negocio = ?
            GROUP BY
                u.id_usuario,
                u.nombre,
                u.usuario,
                u.id_rol,
                u.activo
            ORDER BY u.id_usuario
        `, [idNegocio]);

        const usuarios = rows.map(u => ({
            ...u,
            activo: Number(u.activo) === 1,
            permisos: Number(u.id_rol) === 1
                ? [...modulosDisponibles]
                : (u.permisos ? u.permisos.split(',') : [])
        }));

        res.json({ success: true, usuarios });

    } catch (error) {
        next(error);
    }
};

// Registro público de un negocio y su administrador inicial.
const registrarNegocio = async (req, res, next) => {
    let conexion;
    let llaveSlug;

    try {
        const {
            nombreNegocio,
            sede: sedeSolicitada,
            nombrePropietario,
            usuario,
            contrasena
        } = req.body || {};

        if (
            typeof nombreNegocio !== 'string' ||
            typeof nombrePropietario !== 'string' ||
            typeof contrasena !== 'string'
        ) {
            return res.status(400).json({
                success: false,
                message: 'Debes proporcionar el nombre del negocio, el propietario y la contraseña.'
            });
        }

        const negocio = nombreNegocio.trim();
        const sede = sedeSolicitada === undefined ? 'Principal'
            : typeof sedeSolicitada === 'string' ? sedeSolicitada.trim() : '';
        const propietario = nombrePropietario.trim();
        const password = contrasena;

        if (negocio.length < 2 || negocio.length > 150) {
            return res.status(400).json({
                success: false,
                message: 'El nombre del negocio debe tener entre 2 y 150 caracteres.'
            });
        }

        if (sede.length < 2 || sede.length > 100) {
            return res.status(400).json({
                success: false,
                message: 'La sede o barrio debe tener entre 2 y 100 caracteres.'
            });
        }

        if (propietario.length < 2 || propietario.length > 100) {
            return res.status(400).json({
                success: false,
                message: 'El nombre del propietario debe tener entre 2 y 100 caracteres.'
            });
        }

        if (!validBusinessPassword(password)) {
            return res.status(400).json({
                success: false,
                message: MENSAJE_CONTRASENA_NEGOCIO
            });
        }

        const baseSlug = crearSlugLegible(negocio, sede);
        const baseUsuario = usuario === undefined
            ? normalizarTexto(propietario).slice(0, 45) || 'propietario'
            : typeof usuario === 'string' ? usuario.trim() : '';
        if (!/^[a-zA-Z0-9_.-]{1,50}$/.test(baseUsuario) || (usuario !== undefined && baseUsuario.length < 3)) {
            return res.status(400).json({ success: false, message: 'Ingresa un usuario de 3 a 50 caracteres, sin espacios.' });
        }

        const hash = await bcrypt.hash(password, 12);

        conexion = await db.getConnection();
        await conexion.beginTransaction();

        llaveSlug = 'negocio-slug:' + createHash('sha256').update(baseSlug).digest('hex').slice(0, 40);
        const [[{ adquirido }]] = await conexion.execute('SELECT GET_LOCK(?, 10) AS adquirido', [llaveSlug]);
        if (adquirido !== 1) throw new Error('No se pudo reservar un identificador de negocio.');
        let slug;
        for (let numero = 1; ; numero += 1) {
            const candidato = numero === 1 ? baseSlug : `${baseSlug.slice(0, 95 - String(numero).length)}-${numero}`;
            const [[{ ocupado }]] = await conexion.execute(
                'SELECT EXISTS(SELECT 1 FROM negocios WHERE slug = ? OR slug_anterior = ?) AS ocupado', [candidato, candidato]);
            if (!ocupado) {
                slug = candidato;
                break;
            }
        }
        const [resultadoNegocio] = await conexion.query(`
            INSERT INTO negocios
                (nombre, slug, sede, estado)
            VALUES (?, ?, ?, 'Pendiente')
        `, [negocio, slug, sede]);

        const idNegocio = resultadoNegocio.insertId;

        const [resultadoUsuario] = await conexion.query(`
            INSERT INTO usuarios
                (nombre, usuario, contrasena, id_rol, id_negocio, activo)
            VALUES (?, ?, ?, 1, ?, 1)
        `, [
            propietario,
            baseUsuario,
            hash,
            idNegocio
        ]);

        await conexion.commit();

        res.status(201).json({
            success: true,
            message: 'Registro recibido. Tu negocio está pendiente de autorización.',
            negocio: {
                id_negocio: idNegocio,
                nombre: negocio,
                sede,
                slug,
                estado: 'Pendiente'
            },
            usuario: {
                id_usuario: resultadoUsuario.insertId,
                nombre: propietario,
                usuario: baseUsuario
            },
            usuarioGenerado: baseUsuario
        });

    } catch (error) {
        if (conexion) {
            await conexion.rollback();
        }

        next(error);

    } finally {
        if (conexion) {
            if (llaveSlug) await conexion.execute('SELECT RELEASE_LOCK(?)', [llaveSlug]).catch(() => {});
            conexion.release();
        }
    }
};

// Inicio de sesión por negocio, usuario y contraseña.
const login = async (req, res, next) => {
    try {
        const {
            slug,
            negocio,
            usuario,
            password,
            contrasena
        } = req.body || {};

        const identificadorNegocio = typeof (slug || negocio) === 'string' ? (slug || negocio).trim() : '';
        const nombreUsuario = typeof usuario === 'string' ? usuario.trim() : '';
        const passIngresada = password ?? contrasena;

        if (!identificadorNegocio || identificadorNegocio.length > 100 || !nombreUsuario ||
            nombreUsuario.length > 50 || typeof passIngresada !== 'string' || !passIngresada ||
            Buffer.byteLength(passIngresada) > 72) {
            return res.status(400).json({
                success: false,
                message: 'Debes ingresar el negocio, el usuario y la contraseña.'
            });
        }

        const [negocios] = await db.query(`
            SELECT id_negocio, nombre, slug, sede, estado, version_sesion
            FROM negocios
            WHERE slug = ? OR slug_anterior = ?
            LIMIT 1
        `, [identificadorNegocio, identificadorNegocio]);

        if (negocios.length === 0) {
            return res.status(401).json({
                success: false,
                message: 'No se encontró el negocio indicado.'
            });
        }

        const negocioEncontrado = negocios[0];

        if (negocioEncontrado.estado !== 'Activo') {
            return res.status(403).json({
                success: false,
                message: negocioEncontrado.estado === 'Pendiente'
                    ? 'Tu negocio está pendiente de autorización. Comunícate con el administrador del servicio.'
                    : 'El acceso a este negocio está suspendido.'
            });
        }

        const [usuarios] = await db.query(`
            SELECT
                id_usuario,
                nombre,
                usuario,
                contrasena,
                id_rol,
                id_negocio,
                activo,
                version_sesion
            FROM usuarios
            WHERE usuario = ?
              AND id_negocio = ?
            LIMIT 1
        `, [nombreUsuario, negocioEncontrado.id_negocio]);

        if (usuarios.length === 0) {
            return res.status(401).json({
                success: false,
                message: 'Usuario o contraseña incorrectos.'
            });
        }

        const user = usuarios[0];

        if (Number(user.activo) !== 1) {
            return res.status(403).json({
                success: false,
                message: 'Esta cuenta está desactivada. Comunícate con el administrador de tu negocio.'
            });
        }

        const contrasenaGuardada = String(user.contrasena || '');
        let contrasenaValida = false;

        const esHashBcrypt = /^\$2[aby]\$\d{2}\$/.test(contrasenaGuardada);

        if (esHashBcrypt) {
            contrasenaValida = await bcrypt.compare(
                passIngresada,
                contrasenaGuardada
            );
        } else {
            // Compatibilidad temporal con contraseñas antiguas.
            contrasenaValida =
                contrasenaGuardada.trim() === passIngresada.trim();

            if (contrasenaValida) {
                const nuevoHash = await bcrypt.hash(passIngresada, 12);

                await db.query(`
                    UPDATE usuarios
                    SET contrasena = ?
                    WHERE id_usuario = ?
                      AND id_negocio = ?
                      AND activo = 1 AND version_sesion = ?
                `, [
                    nuevoHash,
                    user.id_usuario,
                    user.id_negocio,
                    user.version_sesion
                ]);
            }
        }

        if (!contrasenaValida) {
            return res.status(401).json({
                success: false,
                message: 'Usuario o contraseña incorrectos.'
            });
        }

        let permisos = [];

        if (Number(user.id_rol) === 1) {
            permisos = [...modulosDisponibles];
        } else {
            const [permisosUsuario] = await db.query(`
                SELECT p.modulo
                FROM permisos_usuario p
                INNER JOIN usuarios u
                    ON u.id_usuario = p.id_usuario
                WHERE p.id_usuario = ?
                  AND u.id_negocio = ?
                  AND u.activo = 1
                  AND p.habilitado = 1
            `, [user.id_usuario, user.id_negocio]);

            permisos = permisosUsuario
                .map(p => p.modulo)
                .filter(p => modulosDisponibles.includes(p));
        }

        const rol = Number(user.id_rol) === 1 ? 'ADMIN' : 'CAJERO';
        const token = signSession('negocio', {
            id_usuario: user.id_usuario,
            id_negocio: user.id_negocio,
            version_usuario: user.version_sesion,
            version_negocio: negocioEncontrado.version_sesion
        });

        res.json({
            success: true,
            token,
            negocio: {
                id_negocio: negocioEncontrado.id_negocio,
                nombre: negocioEncontrado.nombre,
                sede: negocioEncontrado.sede || 'Principal',
                slug: negocioEncontrado.slug
            },
            usuario: {
                id_usuario: user.id_usuario,
                id_negocio: user.id_negocio,
                nombre: user.nombre,
                usuario: user.usuario,
                rol,
                id_rol: user.id_rol,
                permisos
            }
        });

    } catch (error) {
        next(error);
    }
};

// Contratar cajeros exclusivamente dentro del negocio del administrador.
const crearUsuario = async (req, res, next) => {
    let conexion;

    try {
        const idNegocio = obtenerIdNegocio(req);

        if (!idNegocio) {
            return res.status(401).json({
                success: false,
                message: 'Sesión o negocio inválido.'
            });
        }

        const {
            nombre,
            usuario,
            contrasena,
            permisos
        } = req.body || {};

        if (
            typeof nombre !== 'string' ||
            typeof contrasena !== 'string'
        ) {
            return res.status(400).json({
                success: false,
                message: 'El nombre y la contraseña son obligatorios.'
            });
        }

        const nombreLimpio = nombre.trim();
        const password = contrasena;

        if (nombreLimpio.length < 2 || nombreLimpio.length > 100) {
            return res.status(400).json({
                success: false,
                message: 'El nombre debe tener entre 2 y 100 caracteres.'
            });
        }

        if (!validBusinessPassword(password)) {
            return res.status(400).json({
                success: false,
                message: MENSAJE_CONTRASENA_NEGOCIO
            });
        }

        const nombreUsuarioGenerado = String(
            usuario || normalizarTexto(nombreLimpio)
        ).trim();

        if (!nombreUsuarioGenerado || nombreUsuarioGenerado.length > 50) {
            return res.status(400).json({
                success: false,
                message: 'El nombre de usuario no es válido.'
            });
        }

        const permisosSeleccionados = validarPermisos(
            permisos,
            permisosPredeterminados
        );

        if (permisosSeleccionados === null) {
            return res.status(400).json({
                success: false,
                message: 'La lista contiene permisos no válidos.'
            });
        }

        const hash = await bcrypt.hash(password, 12);

        conexion = await db.getConnection();
        await conexion.beginTransaction();

        const [resultado] = await conexion.query(`
            INSERT INTO usuarios
                (nombre, usuario, contrasena, id_rol, id_negocio, activo)
            VALUES (?, ?, ?, 2, ?, 1)
        `, [
            nombreLimpio,
            nombreUsuarioGenerado,
            hash,
            idNegocio
        ]);

        const idNuevoUsuario = resultado.insertId;

        for (const modulo of permisosSeleccionados) {
            await conexion.query(`
                INSERT INTO permisos_usuario
                    (id_usuario, modulo, habilitado)
                VALUES (?, ?, 1)
            `, [idNuevoUsuario, modulo]);
        }

        await conexion.commit();

        res.status(201).json({
            success: true,
            message: 'Cajero contratado correctamente.',
            id: idNuevoUsuario,
            usuarioGenerado: nombreUsuarioGenerado
        });

    } catch (error) {
        if (conexion) {
            await conexion.rollback();
        }

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'Ese nombre de usuario ya está en uso en tu negocio.'
            });
        }

        next(error);

    } finally {
        if (conexion) {
            conexion.release();
        }
    }
};

// Desactivar un cajero sin borrar sus datos ni su historial.
const eliminarUsuario = async (req, res, next) => {
    try {
        const idNegocio = obtenerIdNegocio(req);
        const idUsuario = Number(req.params.id);
        const idActual = Number(req.usuario?.id_usuario);

        if (
            !idNegocio ||
            !Number.isInteger(idUsuario) ||
            idUsuario <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: 'Identificador inválido.'
            });
        }

        const [usuarios] = await db.query(`
            SELECT id_usuario, id_rol, activo
            FROM usuarios
            WHERE id_usuario = ?
              AND id_negocio = ?
            LIMIT 1
        `, [idUsuario, idNegocio]);

        if (usuarios.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'No se encontró el usuario en tu negocio.'
            });
        }

        if (
            Number(usuarios[0].id_rol) === 1 ||
            idUsuario === idActual
        ) {
            return res.status(403).json({
                success: false,
                message: 'No puedes desactivar al administrador del negocio ni tu propia cuenta.'
            });
        }

        if (Number(usuarios[0].activo) !== 1) {
            return res.json({
                success: true,
                message: 'Este cajero ya estaba desactivado.'
            });
        }

        await db.query(`
            UPDATE usuarios
            SET activo = 0, version_sesion = version_sesion + 1
            WHERE id_usuario = ?
              AND id_negocio = ?
              AND id_rol = 2
        `, [idUsuario, idNegocio]);

        res.json({
            success: true,
            message: 'Cajero desactivado correctamente. Sus ventas y registros históricos se conservaron.'
        });

    } catch (error) {
        next(error);
    }
};
// Reactivar un cajero desactivado sin perder su historial
const reactivarUsuario = async (req, res, next) => {
    try {
        const idNegocio = obtenerIdNegocio(req);
        const idUsuario = Number(req.params.id);

        if (
            !idNegocio ||
            !Number.isInteger(idUsuario) ||
            idUsuario <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: 'Identificador inválido.'
            });
        }

        const [usuarios] = await db.query(`
            SELECT id_usuario, id_rol, activo
            FROM usuarios
            WHERE id_usuario = ?
              AND id_negocio = ?
            LIMIT 1
        `, [idUsuario, idNegocio]);

        if (usuarios.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'No se encontró el usuario en tu negocio.'
            });
        }

        if (Number(usuarios[0].id_rol) !== 2) {
            return res.status(403).json({
                success: false,
                message: 'Solo puedes reactivar cuentas de cajeros.'
            });
        }

        if (Number(usuarios[0].activo) === 1) {
            return res.json({
                success: true,
                message: 'Este cajero ya está activo.'
            });
        }

        await db.query(`
            UPDATE usuarios
            SET activo = 1
            WHERE id_usuario = ?
              AND id_negocio = ?
              AND id_rol = 2
        `, [idUsuario, idNegocio]);

        return res.json({
            success: true,
            message: 'Cajero reactivado correctamente.'
        });

    } catch (error) {
        next(error);
    }
};

// Modificar únicamente cajeros del negocio actual.
const actualizarUsuario = async (req, res, next) => {
    let conexion;

    try {
        const idNegocio = obtenerIdNegocio(req);
        const idUsuario = Number(req.params.id);

        if (
            !idNegocio ||
            !Number.isInteger(idUsuario) ||
            idUsuario <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: 'Identificador inválido.'
            });
        }

        const {
            nombre,
            usuario,
            contrasena,
            permisos
        } = req.body || {};

        if (
            typeof nombre !== 'string' ||
            typeof usuario !== 'string'
        ) {
            return res.status(400).json({
                success: false,
                message: 'El nombre y el usuario son obligatorios.'
            });
        }

        const nombreLimpio = nombre.trim();
        const usuarioLimpio = usuario.trim();

        if (nombreLimpio.length < 2 || nombreLimpio.length > 100) {
            return res.status(400).json({
                success: false,
                message: 'El nombre debe tener entre 2 y 100 caracteres.'
            });
        }

        if (!usuarioLimpio || usuarioLimpio.length > 50) {
            return res.status(400).json({
                success: false,
                message: 'El nombre de usuario no es válido.'
            });
        }

        const permisosSeleccionados = validarPermisos(permisos, []);

        if (permisosSeleccionados === null) {
            return res.status(400).json({
                success: false,
                message: 'La lista contiene permisos no válidos.'
            });
        }

        const [usuarios] = await db.query(`
            SELECT id_usuario, id_rol
            FROM usuarios
            WHERE id_usuario = ?
              AND id_negocio = ?
            LIMIT 1
        `, [idUsuario, idNegocio]);

        if (usuarios.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'No se encontró el usuario en tu negocio.'
            });
        }

        if (Number(usuarios[0].id_rol) === 1) {
            return res.status(403).json({
                success: false,
                message: 'No puedes modificar la cuenta propietaria desde Gestión de Personal.'
            });
        }

        const [duplicado] = await db.query(`
            SELECT id_usuario
            FROM usuarios
            WHERE usuario = ?
              AND id_negocio = ?
              AND id_usuario <> ?
            LIMIT 1
        `, [usuarioLimpio, idNegocio, idUsuario]);

        if (duplicado.length > 0) {
            return res.status(409).json({
                success: false,
                message: 'Ese nombre de usuario ya está en uso en tu negocio.'
            });
        }

        conexion = await db.getConnection();
        await conexion.beginTransaction();

        if (
            contrasena !== undefined &&
            String(contrasena).trim() !== ''
        ) {
            if (
                !validBusinessPassword(contrasena)
            ) {
                await conexion.rollback();

                return res.status(400).json({
                    success: false,
                    message: MENSAJE_CONTRASENA_NEGOCIO
                });
            }

            const hash = await bcrypt.hash(contrasena, 12);

            await conexion.query(`
                UPDATE usuarios
                SET nombre = ?, usuario = ?, contrasena = ?, version_sesion = version_sesion + 1
                WHERE id_usuario = ?
                  AND id_negocio = ?
                  AND id_rol = 2
            `, [
                nombreLimpio,
                usuarioLimpio,
                hash,
                idUsuario,
                idNegocio
            ]);

        } else {
            await conexion.query(`
                UPDATE usuarios
                SET nombre = ?, usuario = ?
                WHERE id_usuario = ?
                  AND id_negocio = ?
                  AND id_rol = 2
            `, [
                nombreLimpio,
                usuarioLimpio,
                idUsuario,
                idNegocio
            ]);
        }

        await conexion.query(`
            DELETE p FROM permisos_usuario p JOIN usuarios u ON u.id_usuario = p.id_usuario
            WHERE p.id_usuario = ? AND u.id_negocio = ?
        `, [idUsuario, idNegocio]);

        for (const modulo of permisosSeleccionados) {
            await conexion.query(`
                INSERT INTO permisos_usuario
                    (id_usuario, modulo, habilitado)
                VALUES (?, ?, 1)
            `, [idUsuario, modulo]);
        }

        await conexion.commit();

        res.json({
            success: true,
            message: 'Cajero y permisos actualizados correctamente.'
        });

    } catch (error) {
        if (conexion) {
            await conexion.rollback();
        }

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'Ese nombre de usuario ya está en uso en tu negocio.'
            });
        }

        next(error);

    } finally {
        if (conexion) {
            conexion.release();
        }
    }
};

async function cambiarContrasenaAdmin(req, res) {
    const { actual, nueva } = req.body || {};
    if (typeof actual !== 'string' || !actual || Buffer.byteLength(actual) > 72) {
        return res.status(400).json({ success: false, message: 'Escribe tu contraseña actual.' });
    }
    if (!validBusinessPassword(nueva)) {
        return res.status(400).json({ success: false, message: MENSAJE_CONTRASENA_NEGOCIO });
    }

    const { id_usuario, id_negocio, version_usuario, version_negocio } = req.usuario;
    const [[cuenta]] = await db.execute(`
        SELECT contrasena FROM usuarios
        WHERE id_usuario = ? AND id_negocio = ? AND id_rol = 1 AND activo = 1 AND version_sesion = ?
    `, [id_usuario, id_negocio, version_usuario]);
    if (!cuenta || !(await bcrypt.compare(actual, cuenta.contrasena))) {
        return res.status(400).json({ success: false, message: 'La contraseña actual es incorrecta.' });
    }
    if (actual === nueva) {
        return res.status(400).json({ success: false, message: 'Elige una contraseña diferente de la actual.' });
    }

    const hash = await bcrypt.hash(nueva, 12);
    const [resultado] = await db.execute(`
        UPDATE usuarios u JOIN negocios n ON n.id_negocio = u.id_negocio
        SET u.contrasena = ?, u.version_sesion = u.version_sesion + 1
        WHERE u.id_usuario = ? AND u.id_negocio = ? AND u.id_rol = 1 AND u.activo = 1
          AND u.version_sesion = ? AND n.version_sesion = ? AND n.estado = 'Activo'
    `, [hash, id_usuario, id_negocio, version_usuario, version_negocio]);
    if (resultado.affectedRows !== 1) {
        return res.status(409).json({ success: false, message: 'Tu sesión ha cambiado. Inicia sesión de nuevo.' });
    }
    res.json({ success: true, message: 'Contraseña actualizada. Inicia sesión con la nueva.' });
}

module.exports = {
    cambiarContrasenaAdmin,
    obtenerUsuarios,
    registrarNegocio,
    login,
    crearUsuario,
    eliminarUsuario,
    actualizarUsuario,
    reactivarUsuario
};
