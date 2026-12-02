
const db = require('../config/db');
const { paginaValida, datosPagina } = require('../services/paginacion');

const STOCK_MAXIMO = 2147483647;

// Validar los datos de un producto antes de guardarlo
const validarDatosProducto = (datos = {}) => {
    const {
        codigo_barras,
        descripcion,
        id_categoria,
        costo_unitario,
        precio_venta,
        stock_actual,
        stock_minimo,
        es_perecedero
    } = datos;

    if (
        typeof descripcion !== 'string' ||
        descripcion.trim().length === 0 ||
        descripcion.trim().length > 150
    ) {
        return 'La descripción es obligatoria y no puede superar 150 caracteres.';
    }

    if (
        codigo_barras !== undefined &&
        codigo_barras !== null &&
        String(codigo_barras).length > 100
    ) {
        return 'El código de barras no puede superar 100 caracteres.';
    }

    const categoria = Number(id_categoria);
    const costo = Number(costo_unitario);
    const precio = Number(precio_venta);
    const stock = Number(stock_actual);
    const minimo = Number(stock_minimo);
    const perecedero = Number(es_perecedero ?? 0);

    if (!Number.isInteger(categoria) || categoria <= 0) {
        return 'Selecciona una categoría válida.';
    }

    if (
        costo_unitario === undefined ||
        costo_unitario === null ||
        costo_unitario === '' ||
        !Number.isFinite(costo) ||
        costo < 0 ||
        costo > 99999999.99
    ) {
        return 'El costo debe ser un número válido y no negativo.';
    }

    if (
        precio_venta === undefined ||
        precio_venta === null ||
        precio_venta === '' ||
        !Number.isFinite(precio) ||
        precio < 0 ||
        precio > 99999999.99
    ) {
        return 'El precio de venta debe ser un número válido y no negativo.';
    }

    if (
        stock_actual === undefined ||
        stock_actual === null ||
        stock_actual === '' ||
        !Number.isInteger(stock) ||
        stock < 0 ||
        stock > STOCK_MAXIMO
    ) {
        return 'El stock debe ser un entero entre 0 y 2147483647.';
    }

    if (
        stock_minimo === undefined ||
        stock_minimo === null ||
        stock_minimo === '' ||
        !Number.isInteger(minimo) ||
        minimo < 0 ||
        minimo > STOCK_MAXIMO
    ) {
        return 'El stock mínimo debe ser un entero entre 0 y 2147483647.';
    }

    if (![0, 1].includes(perecedero)) {
        return 'El campo de producto perecedero debe ser 0 o 1.';
    }

    return null;
};

// Obtener productos activos del negocio de la sesión
const obtenerProductos = async (req, res, next) => {
    try {
        const idNegocio = Number(req.usuario.id_negocio);

        // POS utiliza el catálogo completo. Inventario solicita una página explícita.
        const { pagina, q = '', vista } = req.query;
        const solicitada = pagina === undefined ? null : paginaValida(pagina);
        if (solicitada === 0 || typeof q !== 'string' || q.length > 150) {
            return res.status(400).json({ success: false, message: 'La página o el filtro no son válidos.' });
        }

        const parametros = [idNegocio];
        let desde = 'FROM productos WHERE id_negocio = ? AND activo = 1';
        const texto = q.trim();
        if (texto) {
            desde += ' AND (LOCATE(?, descripcion) > 0 OR LOCATE(?, codigo_barras) > 0)';
            parametros.push(texto, texto);
        }
        let paginacion;
        if (solicitada) {
            const [[{ total }]] = await db.execute('SELECT COUNT(*) AS total ' + desde, parametros);
            paginacion = datosPagina(total, solicitada);
        }
        const orden = ' ORDER BY descripcion ASC, id_producto ASC';
        const campos = vista === 'alertas'
            ? 'id_producto, stock_actual, IF(stock_actual = 0, descripcion, NULL) AS descripcion'
            : '*';
        const [productos] = await db.execute('SELECT ' + campos + ' ' + desde + orden + (paginacion ? ' LIMIT ? OFFSET ?' : ''),
            paginacion ? [...parametros, paginacion.limite, paginacion.offset] : parametros);
        res.json({ success: true, productos, paginacion });
    } catch (error) {
        next(error);
    }
};

// Obtener categorías únicamente del negocio de la sesión
const obtenerCategorias = async (req, res, next) => {
    try {
        const idNegocio = Number(req.usuario.id_negocio);

        const [rows] = await db.query(
            `SELECT *
             FROM categorias
             WHERE id_negocio = ?
             ORDER BY id_categoria ASC`,
            [idNegocio]
        );

        res.json({
            success: true,
            categorias: rows
        });
    } catch (error) {
        next(error);
    }
};

// Buscar producto por código dentro del negocio
const crearCategoria = async (req, res, next) => {
    const nombre = typeof req.body?.nombre === 'string' ? req.body.nombre.trim() : '';
    if (!nombre || nombre.length > 100) {
        return res.status(400).json({ success: false, message: 'Ingresa un nombre de hasta 100 caracteres.' });
    }
    try {
        const [result] = await db.execute('INSERT INTO categorias (id_negocio, nombre) VALUES (?, ?)',
            [req.usuario.id_negocio, nombre]);
        res.status(201).json({ success: true, categoria: { id_categoria: result.insertId, nombre } });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ success: false, message: 'Ya existe una categoría con ese nombre.' });
        }
        next(error);
    }
};

const buscarPorCodigo = async (req, res, next) => {
    try {
        const codigo = String(req.params.codigo ?? '').trim();
        const idNegocio = Number(req.usuario.id_negocio);

        if (!codigo) {
            return res.status(400).json({
                success: false,
                message: 'Debes proporcionar un código de barras.'
            });
        }

        const [rows] = await db.query(
            `SELECT *
             FROM productos
             WHERE codigo_barras = ?
               AND id_negocio = ?
               AND activo = 1
             LIMIT 1`,
            [codigo, idNegocio]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Producto no encontrado.'
            });
        }

        res.json({
            success: true,
            producto: rows[0]
        });
    } catch (error) {
        next(error);
    }
};

// Comprobar que una categoría pertenece al negocio
const categoriaPerteneceNegocio = async (
    conexion,
    idCategoria,
    idNegocio
) => {
    const [categorias] = await conexion.query(
        `SELECT id_categoria
         FROM categorias
         WHERE id_categoria = ?
           AND id_negocio = ?
         LIMIT 1`,
        [idCategoria, idNegocio]
    );

    return categorias.length > 0;
};

// Crear producto
const crearProducto = async (req, res, next) => {
    try {
        const idNegocio = Number(req.usuario.id_negocio);

        const {
            codigo_barras,
            descripcion,
            id_categoria,
            costo_unitario,
            precio_venta,
            stock_actual,
            stock_minimo,
            es_perecedero
        } = req.body || {};

        const errorValidacion = validarDatosProducto(req.body);

        if (errorValidacion) {
            return res.status(400).json({
                success: false,
                message: errorValidacion
            });
        }

        const stock = Number(stock_actual);
        const categoria = Number(id_categoria);
        const costo = Number(costo_unitario);
        const precio = Number(precio_venta);
        const stockMinimo = Number(stock_minimo);
        const perecedero = Number(es_perecedero ?? 0);
        const codigo = codigo_barras == null
            ? null
            : String(codigo_barras).trim();
        const nombreProducto = descripcion.trim();

        const categoriaValida = await categoriaPerteneceNegocio(
            db,
            categoria,
            idNegocio
        );

        if (!categoriaValida) {
            return res.status(400).json({
                success: false,
                message: 'La categoría seleccionada no pertenece a este negocio.'
            });
        }

        const query = `
            INSERT INTO productos (
                id_negocio,
                codigo_barras,
                descripcion,
                id_categoria,
                costo_unitario,
                precio_venta,
                stock_actual,
                stock_minimo,
                es_perecedero,
                activo
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        `;

        const [resultado] = await db.query(query, [
            idNegocio,
            codigo,
            nombreProducto,
            categoria,
            costo,
            precio,
            stock,
            stockMinimo,
            perecedero
        ]);

        res.status(201).json({
            success: true,
            message: 'Producto creado correctamente.',
            id: resultado.insertId
        });
    } catch (error) {
        next(error);
    }
};

// Actualizar producto únicamente dentro del negocio
const actualizarProducto = async (req, res, next) => {
    try {
        const idProducto = Number(req.params.id);
        const idNegocio = Number(req.usuario.id_negocio);

        if (!Number.isInteger(idProducto) || idProducto <= 0) {
            return res.status(400).json({
                success: false,
                message: 'El identificador del producto no es válido.'
            });
        }

        const errorValidacion = validarDatosProducto(req.body);

        if (errorValidacion) {
            return res.status(400).json({
                success: false,
                message: errorValidacion
            });
        }

        const {
            codigo_barras,
            descripcion,
            id_categoria,
            costo_unitario,
            precio_venta,
            stock_actual,
            stock_minimo,
            es_perecedero
        } = req.body || {};

        const categoria = Number(id_categoria);
        const costo = Number(costo_unitario);
        const precio = Number(precio_venta);
        const stock = Number(stock_actual);
        const stockMinimo = Number(stock_minimo);
        const perecedero = Number(es_perecedero ?? 0);
        const codigo = codigo_barras == null
            ? null
            : String(codigo_barras).trim();
        const nombreProducto = descripcion.trim();

        const categoriaValida = await categoriaPerteneceNegocio(
            db,
            categoria,
            idNegocio
        );

        if (!categoriaValida) {
            return res.status(400).json({
                success: false,
                message: 'La categoría seleccionada no pertenece a este negocio.'
            });
        }

        const stockAnterior = req.body.stock_anterior;
        if (stockAnterior !== undefined && (!Number.isInteger(stockAnterior) || stockAnterior < 0 || stockAnterior > STOCK_MAXIMO)) {
            return res.status(400).json({ success: false, message: 'El stock anterior es inválido.' });
        }
        const actualizarExistencias = stockAnterior === undefined || stockAnterior !== stock;
        const stockEsperado = actualizarExistencias ? stockAnterior ?? null : null;

        const query = `
            UPDATE productos
            SET codigo_barras = ?,
                descripcion = ?,
                id_categoria = ?,
                costo_unitario = ?,
                precio_venta = ?,
                stock_actual = IF(?, ?, stock_actual),
                stock_minimo = ?,
                es_perecedero = ?
            WHERE id_producto = ?
              AND id_negocio = ?
              AND activo = 1
              AND (? IS NULL OR stock_actual = ?)
        `;

        const [resultado] = await db.query(query, [
            codigo,
            nombreProducto,
            categoria,
            costo,
            precio,
            actualizarExistencias,
            stock,
            stockMinimo,
            perecedero,
            idProducto,
            idNegocio,
            stockEsperado,
            stockEsperado
        ]);

        if (resultado.affectedRows === 0) {
            const [productosExistentes] = await db.query(
                `SELECT id_producto
                 FROM productos
                 WHERE id_producto = ?
                   AND id_negocio = ?
                   AND activo = 1
                 LIMIT 1`,
                [idProducto, idNegocio]
            );

            if (productosExistentes.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'Producto no encontrado o desactivado.'
                });
            }
            if (stockEsperado !== null) {
                return res.status(409).json({ success: false, message: 'El stock cambió. Vuelve a abrir el producto antes de ajustarlo.' });
            }
        }

        res.json({
            success: true,
            message: 'Producto actualizado correctamente.'
        });
    } catch (error) {
        next(error);
    }
};

// Ajustar stock únicamente de productos del negocio
const ajustarStock = async (req, res, next) => {
    try {
        const idProducto = Number(req.params.id);
        const idNegocio = Number(req.usuario.id_negocio);
        const { cantidad_sumar } = req.body || {};

        const cantidad = Number(cantidad_sumar);

        if (!Number.isInteger(idProducto) || idProducto <= 0) {
            return res.status(400).json({
                success: false,
                message: 'El identificador del producto no es válido.'
            });
        }

        if (
            cantidad_sumar === undefined ||
            cantidad_sumar === null ||
            cantidad_sumar === '' ||
            !Number.isSafeInteger(cantidad) ||
            cantidad === 0 ||
            Math.abs(cantidad) > STOCK_MAXIMO
        ) {
            return res.status(400).json({
                success: false,
                message: 'Ingresa una cantidad entera válida diferente de cero.'
            });
        }

        const query = `
            UPDATE productos
            SET stock_actual = stock_actual + ?
            WHERE id_producto = ?
              AND id_negocio = ?
              AND activo = 1
              AND stock_actual + ? >= 0
              AND stock_actual + ? <= ?
        `;

        const [resultado] = await db.query(query, [
            cantidad,
            idProducto,
            idNegocio,
            cantidad,
            cantidad,
            STOCK_MAXIMO
        ]);

        if (resultado.affectedRows === 0) {
            const [productos] = await db.query(
                `SELECT stock_actual, activo
                 FROM productos
                 WHERE id_producto = ?
                   AND id_negocio = ?
                 LIMIT 1`,
                [idProducto, idNegocio]
            );

            if (
                productos.length === 0 ||
                Number(productos[0].activo) === 0
            ) {
                return res.status(404).json({
                    success: false,
                    message: 'Producto no encontrado o desactivado.'
                });
            }

            const stockActual = Number(productos[0].stock_actual);

            if (cantidad < 0) {
                return res.status(400).json({
                    success: false,
                    message: `No puedes retirar ${Math.abs(cantidad)} unidades. Solo tienes ${stockActual} disponibles.`
                });
            }

            return res.status(400).json({
                success: false,
                message: 'La cantidad supera el máximo de stock permitido.'
            });
        }

        res.json({
            success: true,
            message: cantidad > 0
                ? 'Inventario aumentado correctamente.'
                : 'Unidades dadas de baja correctamente.'
        });
    } catch (error) {
        next(error);
    }
};

// Eliminar o desactivar producto según su historial
const eliminarProducto = async (req, res, next) => {
    let conexion;
    let transaccionIniciada = false;

    try {
        const idProducto = Number(req.params.id);
        const idNegocio = Number(req.usuario.id_negocio);

        if (!Number.isInteger(idProducto) || idProducto <= 0) {
            return res.status(400).json({
                success: false,
                message: 'El identificador del producto no es válido.'
            });
        }

        conexion = await db.getConnection();

        await conexion.beginTransaction();
        transaccionIniciada = true;

        const [productos] = await conexion.query(
            `SELECT id_producto, activo, stock_actual
             FROM productos
             WHERE id_producto = ?
               AND id_negocio = ?
             FOR UPDATE`,
            [idProducto, idNegocio]
        );

        if (
            productos.length === 0 ||
            Number(productos[0].activo) === 0
        ) {
            await conexion.rollback();
            transaccionIniciada = false;

            return res.status(404).json({
                success: false,
                message: 'Producto no encontrado o ya desactivado.'
            });
        }

        const stock = Number(productos[0].stock_actual);

        if (stock !== 0) {
            await conexion.rollback();
            transaccionIniciada = false;

            return res.status(400).json({
                success: false,
                message: `No puedes eliminar este producto porque todavía tiene ${stock} unidades. Primero debes dar de baja todas sus existencias.`
            });
        }

        // Comprobar historial de ventas del mismo negocio
        const [ventas] = await conexion.query(
            `SELECT COUNT(*) AS total
             FROM detalle_ventas
             WHERE id_producto = ?
               AND id_negocio = ?`,
            [idProducto, idNegocio]
        );

        // Comprobar historial de compras del mismo negocio
        const [compras] = await conexion.query(
            `SELECT COUNT(*) AS total
             FROM detalle_compras
             WHERE id_producto = ?
               AND id_negocio = ?`,
            [idProducto, idNegocio]
        );

        // Si tiene historial, conservar el registro y desactivarlo
        if (
            Number(ventas[0].total) > 0 ||
            Number(compras[0].total) > 0
        ) {
            await conexion.query(
                `UPDATE productos
                 SET activo = 0
                 WHERE id_producto = ?
                   AND id_negocio = ?`,
                [idProducto, idNegocio]
            );

            await conexion.commit();
            transaccionIniciada = false;

            return res.json({
                success: true,
                desactivado: true,
                message: 'El producto tenía historial de ventas o compras. Se desactivó y se conservó su historial.'
            });
        }

        // Si nunca tuvo movimientos, eliminarlo definitivamente
        await conexion.query(
            `DELETE FROM productos
             WHERE id_producto = ?
               AND id_negocio = ?`,
            [idProducto, idNegocio]
        );

        await conexion.commit();
        transaccionIniciada = false;

        res.json({
            success: true,
            desactivado: false,
            message: 'Producto eliminado definitivamente.'
        });
    } catch (error) {
        if (conexion && transaccionIniciada) {
            try {
                await conexion.rollback();
            } catch (errorRollback) {
                console.error(
                    'Error al revertir la transacción de eliminación:',
                    errorRollback.code || errorRollback.name
                );
            }
        }

        next(error);
    } finally {
        if (conexion) {
            conexion.release();
        }
    }
};

module.exports = {
    obtenerProductos,
    obtenerCategorias,
    crearCategoria,
    buscarPorCodigo,
    crearProducto,
    actualizarProducto,
    ajustarStock,
    eliminarProducto
};
