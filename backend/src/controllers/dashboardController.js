
const db = require('../config/db');

// Validar que una fecha tenga formato YYYY-MM-DD
// y que exista realmente en el calendario.
const esFechaValida = (fecha) => {
    if (
        typeof fecha !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(fecha)
    ) {
        return false;
    }

    const [anio, mes, dia] = fecha.split('-').map(Number);

    const fechaComprobada = new Date(
        Date.UTC(anio, mes - 1, dia)
    );

    return (
        fechaComprobada.getUTCFullYear() === anio &&
        fechaComprobada.getUTCMonth() === mes - 1 &&
        fechaComprobada.getUTCDate() === dia
    );
};

// Obtener estadísticas para el Dashboard.
const obtenerDashboard = async (req, res, next) => {
    try {
        // Obtener el negocio desde la sesión autenticada.
        const idNegocio = Number(req.usuario?.id_negocio);

        if (
            !Number.isSafeInteger(idNegocio) ||
            idNegocio <= 0
        ) {
            return res.status(401).json({
                success: false,
                message: 'La sesión no tiene un negocio válido.'
            });
        }

        const { fechaInicio, fechaFin } = req.query;

        // Obtener la fecha local de Colombia.
        const hoy = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Bogota'
        }).format(new Date());

        const inicio = fechaInicio || hoy;
        const fin = fechaFin || hoy;

        // Validar el rango de fechas.
        if (
            !esFechaValida(inicio) ||
            !esFechaValida(fin) ||
            inicio > fin
        ) {
            return res.status(400).json({
                success: false,
                message: 'El rango de fechas no es válido.'
            });
        }

        // Detectar columnas disponibles para los pagos.
        const [columnas] = await db.query(
            'SHOW COLUMNS FROM ventas'
        );

        const nombres = new Set(
            columnas.map((columna) => columna.Field)
        );

        const campoEfectivo = nombres.has('monto_efectivo')
            ? `COALESCE(SUM(
                CASE
                    WHEN v.metodo_pago = 'Efectivo'
                        THEN v.total
                    WHEN v.metodo_pago = 'Mixto'
                        THEN COALESCE(v.monto_efectivo, 0)
                    ELSE 0
                END
            ), 0)`
            : `COALESCE(SUM(
                CASE
                    WHEN v.metodo_pago = 'Efectivo'
                        THEN v.total
                    ELSE 0
                END
            ), 0)`;

        const campoTransferencia = nombres.has('monto_transferencia')
            ? `COALESCE(SUM(
                CASE
                    WHEN v.metodo_pago = 'Transferencia'
                        THEN v.total
                    WHEN v.metodo_pago = 'Mixto'
                        THEN COALESCE(v.monto_transferencia, 0)
                    ELSE 0
                END
            ), 0)`
            : `COALESCE(SUM(
                CASE
                    WHEN v.metodo_pago = 'Transferencia'
                        THEN v.total
                    ELSE 0
                END
            ), 0)`;

        // Filtro que incluye el día completo de inicio y fin.
        const condicionFechas = `
            v.fecha_hora >= ?
            AND v.fecha_hora < DATE_ADD(?, INTERVAL 1 DAY)
        `;

        // 1. Resumen general del negocio.
        const [resumen] = await db.query(`
            SELECT
                COUNT(*) AS cantidadVentas,
                COALESCE(SUM(v.total), 0) AS ventasTotales,
                ${campoEfectivo} AS efectivo,
                ${campoTransferencia} AS transferencia
            FROM ventas v
            WHERE v.id_negocio = ?
              AND ${condicionFechas}
              AND v.estado = 'Completada'
        `, [
            idNegocio,
            inicio,
            fin
        ]);

        // 2. Ganancia estimada del negocio.
        const [ganancia] = await db.query(`
            SELECT
                COALESCE(
                    SUM(
                        (dv.precio_unitario - p.costo_unitario)
                        * dv.cantidad
                    ),
                    0
                ) AS gananciaTotal
            FROM detalle_ventas dv
            INNER JOIN ventas v
                ON dv.id_venta = v.id_venta
               AND dv.id_negocio = v.id_negocio
            INNER JOIN productos p
                ON dv.id_producto = p.id_producto
               AND dv.id_negocio = p.id_negocio
            WHERE v.id_negocio = ?
              AND dv.id_negocio = ?
              AND v.fecha_hora >= ?
              AND v.fecha_hora < DATE_ADD(?, INTERVAL 1 DAY)
              AND v.estado = 'Completada'
        `, [
            idNegocio,
            idNegocio,
            inicio,
            fin
        ]);

        // 3. Ventas por día.
        const [ventasPorDia] = await db.query(`
            SELECT
                DATE(v.fecha_hora) AS fecha,
                SUM(v.total) AS total
            FROM ventas v
            WHERE v.id_negocio = ?
              AND ${condicionFechas}
              AND v.estado = 'Completada'
            GROUP BY DATE(v.fecha_hora)
            ORDER BY fecha ASC
        `, [
            idNegocio,
            inicio,
            fin
        ]);

        // 4. Mejor empleado.
        const [mejoresEmpleados] = await db.query(`
            SELECT
                COALESCE(u.nombre, 'Ex-empleado') AS nombre,
                COUNT(v.id_venta) AS cantidadVentas,
                SUM(v.total) AS totalVentas
            FROM ventas v
            LEFT JOIN usuarios u
                ON v.id_cajero = u.id_usuario
               AND v.id_negocio = u.id_negocio
            WHERE v.id_negocio = ?
              AND ${condicionFechas}
              AND v.estado = 'Completada'
            GROUP BY v.id_cajero, u.nombre
            ORDER BY totalVentas DESC
            LIMIT 1
        `, [
            idNegocio,
            inicio,
            fin
        ]);

        // 5. Ventas por empleado.
        const [ventasPorEmpleado] = await db.query(`
            SELECT
                COALESCE(u.nombre, 'Ex-empleado') AS nombre,
                COUNT(v.id_venta) AS cantidadVentas,
                SUM(v.total) AS totalVentas
            FROM ventas v
            LEFT JOIN usuarios u
                ON v.id_cajero = u.id_usuario
               AND v.id_negocio = u.id_negocio
            WHERE v.id_negocio = ?
              AND ${condicionFechas}
              AND v.estado = 'Completada'
            GROUP BY v.id_cajero, u.nombre
            ORDER BY totalVentas DESC
        `, [
            idNegocio,
            inicio,
            fin
        ]);

        // 6. Productos más vendidos.
        const [productosMasVendidos] = await db.query(`
            SELECT
                p.descripcion AS producto,
                SUM(dv.cantidad) AS cantidad,
                SUM(dv.subtotal) AS importe
            FROM detalle_ventas dv
            INNER JOIN ventas v
                ON dv.id_venta = v.id_venta
               AND dv.id_negocio = v.id_negocio
            INNER JOIN productos p
                ON dv.id_producto = p.id_producto
               AND dv.id_negocio = p.id_negocio
            WHERE v.id_negocio = ?
              AND dv.id_negocio = ?
              AND v.fecha_hora >= ?
              AND v.fecha_hora < DATE_ADD(?, INTERVAL 1 DAY)
              AND v.estado = 'Completada'
            GROUP BY p.id_producto, p.descripcion
            ORDER BY cantidad DESC
            LIMIT 5
        `, [
            idNegocio,
            idNegocio,
            inicio,
            fin
        ]);

        // 7. Productos con stock bajo.
        const [productosBajoStock] = await db.query(`
            SELECT
                id_producto,
                descripcion,
                stock_actual,
                stock_minimo
            FROM productos
            WHERE id_negocio = ?
              AND activo = 1
              AND stock_actual <= stock_minimo
            ORDER BY stock_actual ASC
            LIMIT 5
        `, [idNegocio]);

        // 8. Cantidad total de productos con stock bajo.
        const [conteoStock] = await db.query(`
            SELECT
                COUNT(*) AS cantidad
            FROM productos
            WHERE id_negocio = ?
              AND activo = 1
              AND stock_actual <= stock_minimo
        `, [idNegocio]);

        // 9. Últimas ventas del negocio.
        const [ultimasVentas] = await db.query(`
            SELECT
                v.id_venta,
                v.numero_factura,
                v.fecha_hora,
                v.total,
                v.metodo_pago,
                v.estado,
                COALESCE(u.nombre, 'Ex-empleado') AS cajero
            FROM ventas v
            LEFT JOIN usuarios u
                ON v.id_cajero = u.id_usuario
               AND v.id_negocio = u.id_negocio
            WHERE v.id_negocio = ?
            ORDER BY
                v.fecha_hora DESC,
                v.id_venta DESC
            LIMIT 8
        `, [idNegocio]);

        // Respuesta compatible con el frontend.
        return res.json({
            success: true,
            rango: {
                fechaInicio: inicio,
                fechaFin: fin
            },
            resumen: {
                ...resumen[0],
                gananciaTotal: ganancia[0].gananciaTotal,
                productosBajoStock: conteoStock[0].cantidad
            },
            ventasPorDia,
            mejorEmpleado: mejoresEmpleados[0] || null,
            ventasPorEmpleado,
            productosMasVendidos,
            productosBajoStock,
            ultimasVentas
        });

    } catch (error) {
        console.error('Error al obtener Dashboard:', error);
        return next(error);
    }
};

module.exports = {
    obtenerDashboard
};
