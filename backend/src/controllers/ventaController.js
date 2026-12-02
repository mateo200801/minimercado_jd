
const db = require('../config/db');
const { paginaValida, datosPagina } = require('../services/paginacion');
const { createHash, randomUUID } = require('node:crypto');

const STOCK_MAXIMO = 2147483647;
const TOTAL_MAXIMO_CENTAVOS = 9999999999;

// Crear errores que corresponden a datos enviados por el usuario.
const errorValidacion = (mensaje) => {
    const error = new Error(mensaje);
    error.esValidacion = true;
    return error;
};

// Convertir valores monetarios a centavos para evitar errores decimales.
const aCentavos = (valor) => {
    const numero = Number(valor);

    if (!Number.isFinite(numero)) {
        return NaN;
    }

    return Math.round(numero * 100);
};

const desdeCentavos = (centavos) => {
    return Number((centavos / 100).toFixed(2));
};

// Detectar las columnas reales de la tabla ventas.
const obtenerColumnasVentas = async (executor = db) => {
    const [columnas] = await executor.query(
        'SHOW COLUMNS FROM ventas'
    );

    const nombres = new Set(
        columnas.map((columna) => columna.Field)
    );

    const columnaMetodo = columnas.find(
        (columna) => columna.Field === 'metodo_pago'
    );

    const permiteMixto = Boolean(
        columnaMetodo?.Type?.includes("'Mixto'")
    );

    return {
        tieneMontoEfectivo: nombres.has('monto_efectivo'),
        tieneMontoTransferencia: nombres.has('monto_transferencia'),
        permiteMixto
    };
};

// Validar fecha real en formato YYYY-MM-DD.
const validarFecha = (fecha) => {
    if (
        typeof fecha !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(fecha)
    ) {
        return false;
    }

    const [anio, mes, dia] = fecha.split('-').map(Number);

    const fechaComprobacion = new Date(
        Date.UTC(anio, mes - 1, dia)
    );

    return (
        fechaComprobacion.getUTCFullYear() === anio &&
        fechaComprobacion.getUTCMonth() === mes - 1 &&
        fechaComprobacion.getUTCDate() === dia
    );
};

// Validar la sesión y obtener el negocio.
const obtenerIdNegocio = (req) => {
    const idNegocio = Number(req.usuario?.id_negocio);

    if (!Number.isInteger(idNegocio) || idNegocio <= 0) {
        throw errorValidacion(
            'La sesión no tiene un negocio válido.'
        );
    }

    return idNegocio;
};

// 1. Registrar una venta dentro del negocio autenticado.
const registrarVenta = async (req, res, next) => {
    let connection;
    let transaccionIniciada = false;

    try {
        const idNegocio = obtenerIdNegocio(req);
        const idCajero = Number(req.usuario?.id_usuario);

        if (!Number.isInteger(idCajero) || idCajero <= 0) {
            throw errorValidacion(
                'La sesión no tiene un usuario válido.'
            );
        }

        const {
            numero_factura,
            metodo_pago,
            monto_recibido,
            monto_efectivo,
            monto_transferencia,
            total_esperado,
            carrito
        } = req.body || {};

        if (!Array.isArray(carrito) || carrito.length === 0) {
            throw errorValidacion(
                'El carrito de venta está vacío.'
            );
        }

        if (carrito.length > 500) {
            throw errorValidacion(
                'El carrito contiene demasiados productos.'
            );
        }

        const metodo = metodo_pago || 'Efectivo';

        if (
            !['Efectivo', 'Transferencia', 'Mixto'].includes(metodo)
        ) {
            throw errorValidacion(
                'El método de pago no es válido.'
            );
        }

        // Agrupar productos repetidos y validar cantidades.
        const cantidadesPorProducto = new Map();

        for (const item of carrito) {
            if (!item || typeof item !== 'object') {
                throw errorValidacion(
                    'Hay un producto inválido en el carrito.'
                );
            }

            const idProducto = Number(item.id_producto);
            const cantidad = Number(item.cantidad);

            if (
                !Number.isSafeInteger(idProducto) ||
                idProducto <= 0 ||
                !Number.isSafeInteger(cantidad) ||
                cantidad <= 0 ||
                cantidad > STOCK_MAXIMO
            ) {
                throw errorValidacion(
                    'Hay un producto con datos inválidos en el carrito.'
                );
            }

            const cantidadAcumulada =
                (cantidadesPorProducto.get(idProducto) || 0) + cantidad;

            if (
                !Number.isSafeInteger(cantidadAcumulada) ||
                cantidadAcumulada > STOCK_MAXIMO
            ) {
                throw errorValidacion(
                    'La cantidad acumulada de un producto supera el límite permitido.'
                );
            }

            cantidadesPorProducto.set(
                idProducto,
                cantidadAcumulada
            );
        }

        const folioFactura = numero_factura === undefined ? 'FAC-' + randomUUID() : numero_factura;
        if (typeof folioFactura !== 'string' || !/^[a-zA-Z0-9_.-]{1,50}$/.test(folioFactura)) {
            throw errorValidacion('El número de factura no es válido.');
        }
        const productosOrdenados = [...cantidadesPorProducto].sort(([a], [b]) => a - b);
        const huella = createHash('sha256').update(JSON.stringify([
            metodo, monto_recibido, monto_efectivo, monto_transferencia, total_esperado, productosOrdenados
        ])).digest();

        connection = await db.getConnection();
        await connection.beginTransaction();
        transaccionIniciada = true;

        const [[sesion]] = await connection.execute(`
            SELECT u.activo, n.estado, u.version_sesion AS usuario, n.version_sesion AS negocio
            FROM usuarios u JOIN negocios n ON n.id_negocio = u.id_negocio
            WHERE u.id_negocio = ? AND u.id_usuario = ? FOR SHARE
        `, [idNegocio, idCajero]);
        if (!sesion?.activo || sesion.estado !== 'Activo' ||
            sesion.usuario !== req.usuario.version_usuario || sesion.negocio !== req.usuario.version_negocio) {
            throw Object.assign(new Error('La sesión ya no está activa.'), { statusCode: 401 });
        }

        try {
            await connection.execute(`
                INSERT INTO ventas_solicitudes (id_negocio, clave, id_cajero, huella) VALUES (?, ?, ?, ?)
            `, [idNegocio, folioFactura, idCajero, huella]);
        } catch (error) {
            if (error.code !== 'ER_DUP_ENTRY') throw error;
            const [[registrada]] = await connection.execute(`
                SELECT s.huella, s.id_cajero, v.id_venta, v.total, v.estado
                FROM ventas_solicitudes s JOIN ventas v
                    ON v.id_negocio = s.id_negocio AND v.id_venta = s.id_venta
                WHERE s.id_negocio = ? AND s.clave = ? FOR UPDATE
            `, [idNegocio, folioFactura]);
            if (!registrada || !huella.equals(registrada.huella) || registrada.id_cajero !== idCajero ||
                registrada.estado !== 'Completada') {
                throw Object.assign(new Error('El folio ya pertenece a otra operación.'), { statusCode: 409 });
            }
            await connection.rollback();
            transaccionIniciada = false;
            return res.json({ success: true, message: 'La venta ya estaba registrada.',
                ticket: { idVenta: registrada.id_venta, total: Number(registrada.total) } });
        }

        // Consultar precios reales y bloquear los productos en un orden fijo.
        const productosVenta = [];
        let totalCentavos = 0;

        for (const [idProducto, cantidad] of productosOrdenados) {
            const [productos] = await connection.query(
                `SELECT
                    id_producto,
                    descripcion,
                    precio_venta,
                    costo_unitario,
                    stock_actual
                 FROM productos
                 WHERE id_producto = ?
                   AND id_negocio = ?
                   AND activo = 1
                 FOR UPDATE`,
                [idProducto, idNegocio]
            );

            if (productos.length === 0) {
                throw errorValidacion(
                    'Uno de los productos no existe en este negocio o está desactivado.'
                );
            }

            const producto = productos[0];
            const precioCentavos = aCentavos(
                producto.precio_venta
            );

            if (
                !Number.isSafeInteger(precioCentavos) ||
                precioCentavos <= 0
            ) {
                throw errorValidacion(
                    'Uno de los productos tiene un precio de venta inválido.'
                );
            }

            const stockActual = Number(producto.stock_actual);

            if (
                !Number.isSafeInteger(stockActual) ||
                stockActual < cantidad
            ) {
                throw errorValidacion(
                    `Stock insuficiente para el producto: ${producto.descripcion}.`
                );
            }

            const importeCentavos = precioCentavos * cantidad;

            if (!Number.isSafeInteger(importeCentavos)) {
                throw errorValidacion(
                    'El importe de un producto no es válido.'
                );
            }

            totalCentavos += importeCentavos;

            if (
                !Number.isSafeInteger(totalCentavos) ||
                totalCentavos > TOTAL_MAXIMO_CENTAVOS
            ) {
                throw errorValidacion(
                    'El total de la venta supera el máximo permitido.'
                );
            }

            productosVenta.push({
                id_producto: idProducto,
                cantidad,
                precio_unitario: desdeCentavos(precioCentavos),
                costo_historico: producto.costo_unitario,
                subtotal: desdeCentavos(importeCentavos)
            });
        }

        if (totalCentavos <= 0) {
            throw errorValidacion(
                'El total de la venta no es válido.'
            );
        }

        if (total_esperado !== undefined) {
            if (typeof total_esperado !== 'number' || !Number.isFinite(total_esperado)) {
                throw errorValidacion('El total mostrado en el punto de venta no es válido.');
            }
            if (aCentavos(total_esperado) !== totalCentavos) {
                throw Object.assign(new Error('El precio de un producto cambió. Actualiza el carrito antes de cobrar.'), { statusCode: 409 });
            }
        }

        // El total se calcula exclusivamente en el servidor.
        const totalVenta = desdeCentavos(totalCentavos);

        let efectivoCentavos = 0;
        let transferenciaCentavos = 0;
        let recibidoCentavos = totalCentavos;
        let cambioCentavos = 0;

        if (metodo === 'Efectivo') {
            efectivoCentavos = totalCentavos;

            recibidoCentavos = aCentavos(
                monto_recibido ?? totalVenta
            );

            if (
                !Number.isSafeInteger(recibidoCentavos) ||
                recibidoCentavos < totalCentavos || recibidoCentavos > TOTAL_MAXIMO_CENTAVOS
            ) {
                throw errorValidacion(
                    'El dinero recibido no alcanza para pagar la venta.'
                );
            }

            cambioCentavos =
                recibidoCentavos - totalCentavos;

        } else if (metodo === 'Transferencia') {
            transferenciaCentavos = totalCentavos;

        } else {
            efectivoCentavos = aCentavos(
                monto_efectivo ?? 0
            );

            transferenciaCentavos = aCentavos(
                monto_transferencia ?? 0
            );

            if (
                !Number.isSafeInteger(efectivoCentavos) ||
                !Number.isSafeInteger(transferenciaCentavos) ||
                efectivoCentavos < 0 ||
                transferenciaCentavos < 0
            ) {
                throw errorValidacion(
                    'Los valores de pago no son válidos.'
                );
            }

            if (
                efectivoCentavos + transferenciaCentavos !==
                totalCentavos
            ) {
                throw errorValidacion(
                    'La suma del efectivo y la transferencia debe ser igual al total.'
                );
            }
        }

        const efectivo = desdeCentavos(efectivoCentavos);
        const transferencia = desdeCentavos(
            transferenciaCentavos
        );
        const recibido = desdeCentavos(recibidoCentavos);
        const cambio = desdeCentavos(cambioCentavos);

        const esquemaVentas = await obtenerColumnasVentas(
            connection
        );

        const soportaPagoMixto =
            esquemaVentas.permiteMixto &&
            esquemaVentas.tieneMontoEfectivo &&
            esquemaVentas.tieneMontoTransferencia;

        if (metodo === 'Mixto' && !soportaPagoMixto) {
            throw errorValidacion(
                'La tabla ventas todavía no tiene habilitadas las columnas necesarias para el pago Mixto.'
            );
        }

        // Registrar la venta con el negocio y cajero del token.
        let ventaResult;

        if (soportaPagoMixto) {
            [ventaResult] = await connection.query(
                `INSERT INTO ventas (
                    id_negocio,
                    numero_factura,
                    id_cajero,
                    id_cajero_verificado,
                    metodo_pago,
                    subtotal,
                    total,
                    monto_recibido,
                    devuelta,
                    monto_efectivo,
                    monto_transferencia,
                    estado
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Completada')`,
                [
                    idNegocio,
                    folioFactura.trim(),
                    idCajero,
                    idCajero,
                    metodo,
                    totalVenta,
                    totalVenta,
                    recibido,
                    cambio,
                    efectivo,
                    transferencia
                ]
            );
        } else {
            [ventaResult] = await connection.query(
                `INSERT INTO ventas (
                    id_negocio,
                    numero_factura,
                    id_cajero,
                    id_cajero_verificado,
                    metodo_pago,
                    subtotal,
                    total,
                    monto_recibido,
                    devuelta,
                    estado
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Completada')`,
                [
                    idNegocio,
                    folioFactura.trim(),
                    idCajero,
                    idCajero,
                    metodo,
                    totalVenta,
                    totalVenta,
                    recibido,
                    cambio
                ]
            );
        }

        const idVentaGenerado = ventaResult.insertId;

        // Guardar detalles y descontar inventario.
        for (const item of productosVenta) {
            await connection.query(
                `INSERT INTO detalle_ventas (
                    id_negocio,
                    id_venta,
                    id_producto,
                    cantidad,
                    precio_unitario,
                    subtotal,
                    costo_historico
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [
                    idNegocio,
                    idVentaGenerado,
                    item.id_producto,
                    item.cantidad,
                    item.precio_unitario,
                    item.subtotal,
                    item.costo_historico
                ]
            );

            const [actualizacion] = await connection.query(
                `UPDATE productos
                 SET stock_actual = stock_actual - ?
                 WHERE id_producto = ?
                   AND id_negocio = ?
                   AND activo = 1
                   AND stock_actual >= ?`,
                [
                    item.cantidad,
                    item.id_producto,
                    idNegocio,
                    item.cantidad
                ]
            );

            if (actualizacion.affectedRows === 0) {
                throw errorValidacion(
                    'No se pudo descontar el inventario de uno de los productos.'
                );
            }
        }

        await connection.execute(`
            UPDATE ventas_solicitudes SET id_venta = ? WHERE id_negocio = ? AND clave = ?
        `, [idVentaGenerado, idNegocio, folioFactura]);
        await connection.commit();
        transaccionIniciada = false;

        res.status(201).json({
            success: true,
            message: 'Venta registrada con éxito.',
            ticket: {
                idVenta: idVentaGenerado,
                total: totalVenta
            }
        });

    } catch (error) {
        if (connection && transaccionIniciada) {
            try {
                await connection.rollback();
            } catch (errorRollback) {
                console.error(
                    'Error al revertir el registro de venta:',
                    errorRollback.code || errorRollback.name
                );
            }
        }

        if (error.esValidacion) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'Ya existe una venta con ese número de factura en este negocio.'
            });
        }

        next(error);

    } finally {
        if (connection) {
            connection.release();
        }
    }
};


// 2. Obtener historial de ventas del negocio autenticado.
const obtenerVentas = async (req, res, next) => {
    try {
        const idNegocio = obtenerIdNegocio(req);
        const { fecha, fechaInicio, fechaFin, metodo, pagina, q = '' } = req.query;
        const solicitada = paginaValida(pagina);
        if (!solicitada || typeof q !== 'string' || q.length > 150) {
            return res.status(400).json({ success: false, message: 'La página o el filtro no son válidos.' });
        }

        // Conserva el filtro de un día para los clientes que envían `fecha`.
        const fechaUnica = fecha === '' ? undefined : fecha;
        const inicio = fechaInicio ?? fechaUnica;
        const fin = fechaFin ?? fechaUnica;
        if ((inicio !== undefined && !validarFecha(inicio)) ||
            (fin !== undefined && !validarFecha(fin)) ||
            (inicio && fin && inicio > fin)) {
            return res.status(400).json({
                success: false,
                message: 'El rango de fechas indicado no es válido.'
            });
        }

        if (
            metodo &&
            !['Efectivo', 'Transferencia', 'Mixto'].includes(metodo)
        ) {
            return res.status(400).json({
                success: false,
                message: 'El método de pago no es válido.'
            });
        }

        const esquemaVentas = await obtenerColumnasVentas(db);

        const campoEfectivo = esquemaVentas.tieneMontoEfectivo
            ? `COALESCE(
                v.monto_efectivo,
                CASE
                    WHEN v.metodo_pago = 'Efectivo' THEN v.total
                    ELSE 0
                END
            ) AS monto_efectivo`
            : `CASE
                WHEN v.metodo_pago = 'Efectivo' THEN v.total
                ELSE 0
            END AS monto_efectivo`;

        const campoTransferencia =
            esquemaVentas.tieneMontoTransferencia
                ? `COALESCE(
                    v.monto_transferencia,
                    CASE
                        WHEN v.metodo_pago = 'Transferencia' THEN v.total
                        ELSE 0
                    END
                ) AS monto_transferencia`
                : `CASE
                    WHEN v.metodo_pago = 'Transferencia' THEN v.total
                    ELSE 0
                END AS monto_transferencia`;

        const campos = `
            SELECT
                v.id_venta AS idVenta,
                v.numero_factura,
                v.fecha_hora AS fecha,
                DATE_FORMAT(
                    v.fecha_hora,
                    '%Y-%m-%d %H:%i:%s'
                ) AS fecha_colombia,
                v.total,
                v.metodo_pago AS metodo,
                COALESCE(
                    v.monto_recibido,
                    v.total
                ) AS pagoCon,
                COALESCE(v.devuelta, 0) AS cambio,
                ${campoEfectivo},
                ${campoTransferencia},
                v.subtotal,
                COALESCE(
                    v.estado,
                    'Completada'
                ) AS estado,
                COALESCE(
                    u.nombre,
                    'Ex-empleado (Despedido)'
                ) AS cajero
        `;
        let desde = `
            FROM ventas v
            LEFT JOIN usuarios u
                ON v.id_cajero = u.id_usuario
               AND v.id_negocio = u.id_negocio
            WHERE v.id_negocio = ?
        `;

        const condiciones = [];
        const parametros = [idNegocio];

        if (inicio) {
            condiciones.push('v.fecha_hora >= ?');
            parametros.push(`${inicio} 00:00:00`);
        }
        if (fin) {
            condiciones.push('v.fecha_hora < DATE_ADD(?, INTERVAL 1 DAY)');
            parametros.push(`${fin} 00:00:00`);
        }

        if (metodo) {
            condiciones.push('v.metodo_pago = ?');
            parametros.push(metodo);
        }

        const texto = q.trim();
        if (texto) {
            condiciones.push(`(LOCATE(?, CAST(v.id_venta AS CHAR)) > 0 OR LOCATE(?, v.numero_factura) > 0
                OR LOCATE(?, COALESCE(u.nombre, 'Ex-empleado (Despedido)')) > 0 OR LOCATE(?, v.metodo_pago) > 0)`);
            parametros.push(texto, texto, texto, texto);
        }
        if (condiciones.length) desde += ' AND ' + condiciones.join(' AND ');
        const [[{ total }]] = await db.execute('SELECT COUNT(*) AS total ' + desde, parametros);
        const paginacion = datosPagina(total, solicitada);
        const [ventas] = await db.execute(campos + desde +
            ' ORDER BY v.fecha_hora DESC, v.id_venta DESC LIMIT ? OFFSET ?',
            [...parametros, paginacion.limite, paginacion.offset]);

        if (ventas.length > 0) {
            const idsVentas = ventas.map(
                (venta) => venta.idVenta
            );

            const [detalles] = await db.query(
                `SELECT
                    dv.id_venta,
                    dv.cantidad,
                    COALESCE(
                        p.descripcion,
                        'Producto no disponible'
                    ) AS descripcion,
                    dv.subtotal AS importe,
                    dv.precio_unitario
                 FROM detalle_ventas dv
                 LEFT JOIN productos p
                    ON dv.id_producto = p.id_producto
                   AND dv.id_negocio = p.id_negocio
                 WHERE dv.id_negocio = ?
                   AND dv.id_venta IN (?)
                 ORDER BY dv.id_detalle_venta ASC`,
                [idNegocio, idsVentas]
            );

            const detallesPorVenta = new Map();

            for (const detalle of detalles) {
                const lista =
                    detallesPorVenta.get(detalle.id_venta) || [];

                lista.push({
                    cantidad: detalle.cantidad,
                    descripcion: detalle.descripcion,
                    importe: detalle.importe,
                    precio_unitario: detalle.precio_unitario
                });

                detallesPorVenta.set(
                    detalle.id_venta,
                    lista
                );
            }

            for (const venta of ventas) {
                venta.items =
                    detallesPorVenta.get(venta.idVenta) || [];
            }
        }

        res.json({
            success: true,
            ventas,
            paginacion
        });

    } catch (error) {

        next(error);
    }
};


// 3. Cancelar una venta y devolver el inventario.
const cancelarVenta = async (req, res, next) => {
    let connection;
    let transaccionIniciada = false;

    try {
        const idVenta = Number(req.params.idVenta);
        const idNegocio = obtenerIdNegocio(req);
        const motivo = req.body?.motivo ?? 'Anulación desde historial';
        if (typeof motivo !== 'string' || !motivo.trim() || motivo.length > 500) {
            return res.status(400).json({ success: false, message: 'Indica un motivo válido de hasta 500 caracteres.' });
        }

        if (!Number.isInteger(idVenta) || idVenta <= 0) {
            return res.status(400).json({
                success: false,
                message: 'El identificador de la venta no es válido.'
            });
        }

        connection = await db.getConnection();

        await connection.beginTransaction();
        transaccionIniciada = true;

        const [ventaRows] = await connection.query(
            `SELECT *
             FROM ventas
             WHERE id_venta = ?
               AND id_negocio = ?
             FOR UPDATE`,
            [idVenta, idNegocio]
        );

        if (ventaRows.length === 0) {
            await connection.rollback();
            transaccionIniciada = false;

            return res.status(404).json({
                success: false,
                message: 'Venta no encontrada.'
            });
        }

        const venta = ventaRows[0];

        if (
            ['Anulada', 'CANCELADA', 'Anulado'].includes(
                venta.estado
            )
        ) {
            await connection.rollback();
            transaccionIniciada = false;

            return res.status(400).json({
                success: false,
                message: 'La venta ya estaba anulada.'
            });
        }

        const [detalles] = await connection.query(
            `SELECT
                id_producto,
                cantidad
             FROM detalle_ventas
             WHERE id_venta = ?
               AND id_negocio = ?`,
            [idVenta, idNegocio]
        );

        if (detalles.length === 0) {
            await connection.rollback();
            transaccionIniciada = false;

            return res.status(400).json({
                success: false,
                message: 'La venta no tiene detalles para devolver al inventario.'
            });
        }

        // Bloquear y comprobar los productos antes de devolver stock.
        for (const item of detalles) {
            const cantidad = Number(item.cantidad);
            const idProducto = Number(item.id_producto);

            if (
                !Number.isInteger(cantidad) ||
                cantidad <= 0 ||
                !Number.isInteger(idProducto) ||
                idProducto <= 0
            ) {
                throw new Error(
                    'Los detalles de la venta contienen datos inválidos.'
                );
            }

            const [productos] = await connection.query(
                `SELECT stock_actual
                 FROM productos
                 WHERE id_producto = ?
                   AND id_negocio = ?
                 FOR UPDATE`,
                [idProducto, idNegocio]
            );

            if (productos.length === 0) {
                throw new Error(
                    'No se encontró uno de los productos de la venta dentro del negocio.'
                );
            }

            const stockActual = Number(
                productos[0].stock_actual
            );

            if (
                !Number.isSafeInteger(stockActual) ||
                stockActual < 0 ||
                stockActual + cantidad > STOCK_MAXIMO
            ) {
                throw new Error(
                    'La devolución supera el máximo de inventario permitido para uno de los productos.'
                );
            }
        }

        // Devolver inventario.
        for (const item of detalles) {
            await connection.query(
                `UPDATE productos
                 SET stock_actual = stock_actual + ?
                 WHERE id_producto = ?
                   AND id_negocio = ?`,
                [
                    item.cantidad,
                    item.id_producto,
                    idNegocio
                ]
            );
        }

        await connection.execute(`
            INSERT INTO anulaciones_devoluciones (id_negocio, id_venta, id_administrador, motivo)
            VALUES (?, ?, ?, ?)
        `, [idNegocio, idVenta, req.usuario.id_usuario, motivo.trim()]);

        // Marcar venta como anulada.
        await connection.query(
            `UPDATE ventas
             SET estado = 'Anulada'
             WHERE id_venta = ?
               AND id_negocio = ?`,
            [idVenta, idNegocio]
        );

        await connection.commit();
        transaccionIniciada = false;

        res.json({
            success: true,
            message: 'Venta anulada y stock devuelto correctamente.'
        });

    } catch (error) {
        if (connection && transaccionIniciada) {
            try {
                await connection.rollback();
            } catch (errorRollback) {
                console.error(
                    'Error al revertir la anulación de venta:',
                    errorRollback.code || errorRollback.name
                );
            }
        }

        if (
            error.message?.includes('datos inválidos') ||
            error.message?.includes('No se encontró uno de los productos') ||
            error.message?.includes('supera el máximo de inventario')
        ) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }

        next(error);

    } finally {
        if (connection) {
            connection.release();
        }
    }
};

module.exports = {
    registrarVenta,
    obtenerVentas,
    cancelarVenta
};
