
const { verifySession } = require('../config/security');
const db = require('../config/db');

const modulosDisponibles = [
    'dashboard',
    'pos',
    'inventario',
    'historial',
    'corte'
];

// 1. Verificar que el usuario tenga un token válido.
const protegerRuta = (req, res, next) => {
    try {
        req.usuario = verifySession('negocio', req);
        next();

    } catch (error) {
        const nuevoError = new Error('Token inválido o expirado.');
        nuevoError.statusCode = 401;
        next(nuevoError);
    }
};

// 2. Comprobar que el usuario siga activo y pertenezca al negocio.
const verificarNegocioActivo = async (req, res, next) => {
    try {
        const idUsuario = Number(req.usuario?.id_usuario);
        const idNegocio = Number(req.usuario?.id_negocio);

        if (
            !Number.isInteger(idUsuario) ||
            idUsuario <= 0 ||
            !Number.isInteger(idNegocio) ||
            idNegocio <= 0
        ) {
            const error = new Error(
                'La sesión no es válida. Inicia sesión nuevamente.'
            );
            error.statusCode = 401;
            return next(error);
        }

        const [usuarios] = await db.query(`
            SELECT
                u.id_usuario,
                u.nombre,
                u.usuario,
                u.id_rol,
                u.id_negocio,
                u.activo,
                u.version_sesion AS version_usuario,
                n.version_sesion AS version_negocio,
                n.nombre AS nombre_negocio,
                n.estado AS estado_negocio
            FROM usuarios u
            INNER JOIN negocios n
                ON n.id_negocio = u.id_negocio
            WHERE u.id_usuario = ?
              AND u.id_negocio = ?
            LIMIT 1
        `, [idUsuario, idNegocio]);

        if (usuarios.length === 0) {
            const error = new Error(
                'El usuario ya no existe o no pertenece a este negocio. Inicia sesión nuevamente.'
            );
            error.statusCode = 401;
            return next(error);
        }

        const usuarioActual = usuarios[0];

        if (Number(usuarioActual.activo) !== 1) {
            const error = new Error(
                'Tu cuenta está desactivada. Comunícate con el administrador de tu negocio.'
            );
            error.statusCode = 401;
            return next(error);
        }

        if (usuarioActual.estado_negocio !== 'Activo') {
            const error = new Error(
                usuarioActual.estado_negocio === 'Suspendido'
                    ? 'El acceso a este negocio está suspendido.'
                    : 'Este negocio todavía está pendiente de autorización.'
            );
            error.statusCode = 401;
            return next(error);
        }

        if (req.usuario.version_usuario !== usuarioActual.version_usuario ||
            req.usuario.version_negocio !== usuarioActual.version_negocio) {
            return next(Object.assign(new Error('La sesión fue revocada. Inicia sesión de nuevo.'), { statusCode: 401 }));
        }

        req.usuario = {
            ...req.usuario,
            id_usuario: usuarioActual.id_usuario,
            id_negocio: usuarioActual.id_negocio,
            nombre: usuarioActual.nombre,
            usuario: usuarioActual.usuario,
            id_rol: usuarioActual.id_rol
        };

        req.negocio = {
            id_negocio: usuarioActual.id_negocio,
            nombre: usuarioActual.nombre_negocio,
            estado: usuarioActual.estado_negocio
        };

        next();

    } catch (error) {
        next(error);
    }
};

// 3. Permitir exclusivamente a administradores actuales.
const protegerAdmin = (req, res, next) => {
    if (req.usuario && Number(req.usuario.id_rol) === 1) {
        return next();
    }

    const error = new Error(
        'Acceso denegado. Se requieren permisos de administrador.'
    );

    error.statusCode = 403;
    return next(error);
};

// 4. Comprobar permisos de uno o varios módulos.
const protegerPermiso = (modulos) => {
    return async (req, res, next) => {
        try {
            if (!req.usuario) {
                const error = new Error('Debes iniciar sesión.');
                error.statusCode = 401;
                return next(error);
            }

            const listaModulos = Array.isArray(modulos)
                ? modulos
                : [modulos];

            if (
                listaModulos.length === 0 ||
                listaModulos.some(
                    modulo =>
                        typeof modulo !== 'string' ||
                        !modulosDisponibles.includes(modulo)
                )
            ) {
                const error = new Error(
                    'El módulo solicitado no es válido.'
                );
                error.statusCode = 403;
                return next(error);
            }

            // El administrador actual tiene acceso a todos los módulos.
            if (Number(req.usuario.id_rol) === 1) {
                return next();
            }

            const idUsuario = Number(req.usuario.id_usuario);
            const idNegocio = Number(req.usuario.id_negocio);

            if (
                !Number.isInteger(idUsuario) ||
                idUsuario <= 0 ||
                !Number.isInteger(idNegocio) ||
                idNegocio <= 0
            ) {
                const error = new Error(
                    'No se pudo verificar el permiso.'
                );
                error.statusCode = 403;
                return next(error);
            }

            const [permisos] = await db.query(`
                SELECT p.id_permiso
                FROM permisos_usuario p
                INNER JOIN usuarios u
                    ON u.id_usuario = p.id_usuario
                WHERE p.id_usuario = ?
                  AND u.id_negocio = ?
                  AND u.activo = 1
                  AND p.modulo IN (?)
                  AND p.habilitado = 1
                LIMIT 1
            `, [idUsuario, idNegocio, listaModulos]);

            if (permisos.length === 0) {
                const error = new Error(
                    'No tienes permiso para acceder a este módulo.'
                );
                error.statusCode = 403;
                return next(error);
            }

            next();

        } catch (error) {
            next(error);
        }
    };
};

module.exports = {
    protegerRuta,
    verificarNegocioActivo,
    protegerAdmin,
    protegerPermiso
};
