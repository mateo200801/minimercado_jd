
const express = require('express');
const router = express.Router();
const rateLimit = require('../middlewares/rateLimit');
const { emitirCodigo, recuperarContrasena } = require('../controllers/recuperacionController');

// Controladores
const {
    obtenerUsuarios,
    cambiarContrasenaAdmin,
    login,
    registrarNegocio,
    crearUsuario,
    eliminarUsuario,
    actualizarUsuario,
    reactivarUsuario
} = require('../controllers/authController');

const {
    obtenerProductos,
    obtenerCategorias,
    crearCategoria,
    buscarPorCodigo,
    crearProducto,
    actualizarProducto,
    ajustarStock,
    eliminarProducto
} = require('../controllers/productoController');

const {
    registrarVenta,
    obtenerVentas,
    cancelarVenta
} = require('../controllers/ventaController');

const { obtenerCorteDetallado } = require('../controllers/corteController');
const { obtenerDashboard } = require('../controllers/dashboardController');

// Middleware de seguridad
const {
    protegerRuta,
    verificarNegocioActivo,
    protegerAdmin,
    protegerPermiso
} = require('../middlewares/authMiddleware');

// ==========================================
// AUTENTICACIÓN Y REGISTRO DE NEGOCIOS
// ==========================================

// Rutas públicas
router.post('/auth/login', rateLimit(20, 15 * 60_000), login);
router.post('/auth/recuperar-vendedor', rateLimit(10, 15 * 60_000), recuperarContrasena);
router.post('/auth/registro-negocio', rateLimit(8, 60 * 60_000), registrarNegocio);
router.get('/auth/sesion', protegerRuta, verificarNegocioActivo, (_req, res) => res.json({ success: true }));
router.post('/auth/cambiar-contrasena-admin', protegerRuta, verificarNegocioActivo, protegerAdmin,
    rateLimit(10, 15 * 60_000), cambiarContrasenaAdmin);

// ==========================================
// GESTIÓN DE PERSONAL
// Exclusiva para administradores del negocio
// ==========================================

router.get(
    '/usuarios',
    protegerRuta,
    verificarNegocioActivo,
    protegerAdmin,
    obtenerUsuarios
);

router.post('/usuarios/:id/recuperacion', protegerRuta, verificarNegocioActivo, protegerAdmin, rateLimit(20, 15 * 60_000), emitirCodigo);

router.post(
    '/usuarios',
    protegerRuta,
    verificarNegocioActivo,
    protegerAdmin,
    crearUsuario
);

router.put(
    '/usuarios/:id',
    protegerRuta,
    verificarNegocioActivo,
    protegerAdmin,
    actualizarUsuario
);

// Desactivar cajero sin eliminar su historial
router.delete(
    '/usuarios/:id',
    protegerRuta,
    verificarNegocioActivo,
    protegerAdmin,
    eliminarUsuario
);

// Reactivar cajero desactivado
router.put(
    '/usuarios/:id/activar',
    protegerRuta,
    verificarNegocioActivo,
    protegerAdmin,
    reactivarUsuario
);

// ==========================================
// INVENTARIO Y CATEGORÍAS
// ==========================================

// Consultar productos: POS o Inventario
router.get(
    '/productos',
    protegerRuta,
    verificarNegocioActivo,
    protegerPermiso(['pos', 'inventario']),
    obtenerProductos
);

// Consultar categorías: Inventario
router.get(
    '/categorias',
    protegerRuta,
    verificarNegocioActivo,
    protegerPermiso('inventario'),
    obtenerCategorias
);

router.post('/categorias', protegerRuta, verificarNegocioActivo, protegerAdmin, crearCategoria);

router.get(
    '/productos/codigo/:codigo',
    protegerRuta,
    verificarNegocioActivo,
    protegerPermiso(['pos', 'inventario']),
    buscarPorCodigo
);

// Crear productos
router.post(
    '/productos',
    protegerRuta,
    verificarNegocioActivo,
    protegerAdmin,
    crearProducto
);

// Modificar productos
router.put(
    '/productos/:id',
    protegerRuta,
    verificarNegocioActivo,
    protegerAdmin,
    actualizarProducto
);

// Ajustar existencias
router.put(
    '/productos/:id/stock',
    protegerRuta,
    verificarNegocioActivo,
    protegerAdmin,
    ajustarStock
);

// Eliminar productos
router.delete(
    '/productos/:id',
    protegerRuta,
    verificarNegocioActivo,
    protegerAdmin,
    eliminarProducto
);

// ==========================================
// VENTAS E HISTORIAL
// ==========================================

// Registrar ventas: POS
router.post(
    '/ventas',
    protegerRuta,
    verificarNegocioActivo,
    protegerPermiso('pos'),
    registrarVenta
);

// Consultar historial
router.get(
    '/ventas',
    protegerRuta,
    verificarNegocioActivo,
    protegerPermiso('historial'),
    obtenerVentas
);

// Anular ventas: exclusivamente administradores
router.delete(
    '/ventas/:idVenta',
    protegerRuta,
    verificarNegocioActivo,
    protegerAdmin,
    cancelarVenta
);

// ==========================================
// CORTE DE CAJA
// ==========================================

router.get(
    '/corte',
    protegerRuta,
    verificarNegocioActivo,
    protegerPermiso('corte'),
    obtenerCorteDetallado
);

router.get(
    '/corte/detalle',
    protegerRuta,
    verificarNegocioActivo,
    protegerPermiso('corte'),
    obtenerCorteDetallado
);

// ==========================================
// DASHBOARD
// Administradores y cajeros autorizados
// ==========================================

router.get(
    '/dashboard',
    protegerRuta,
    verificarNegocioActivo,
    protegerPermiso('dashboard'),
    obtenerDashboard
);

module.exports = router;
