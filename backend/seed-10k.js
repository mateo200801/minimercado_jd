require('dotenv').config({ quiet: true });
const { createHash } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { parseArgs } = require('node:util');
const mysql = require('mysql2/promise');

const USUARIO = 'deivid_antonio_sandoval_almanza';
const NEGOCIO = 'Minimercado JD';
const SLUG = 'minimercado-jd';
const PRODUCTOS = 1500;
const VENTAS = 8500;
const LOTE = 1000;
const SERIE = 'SUST-JD10K-';
const SEGUNDOS_DIA = 86400;
const BOGOTA = 5 * 3600;

const familias = [
    ['Lácteos', true, 'Leche entera,Leche deslactosada,Yogur de fresa,Yogur natural,Kumis,Avena láctea,Queso campesino,Cuajada,Mantequilla,Arequipe', '200 ml,400 ml,500 g,900 ml,1 L', 4700],
    ['Bebidas', false, 'Agua sin gas,Agua con gas,Gaseosa de cola,Gaseosa de manzana,Té de durazno,Jugo de mango,Jugo de mora,Malta,Limonada,Bebida de panela', '250 ml,350 ml,500 ml,1 L,1.5 L', 2600],
    ['Granos', false, 'Arroz blanco,Lentejas,Fríjol cargamanto,Fríjol negro,Garbanzo,Arveja seca,Maíz para arepas,Harina de trigo,Avena en hojuelas,Panela pulverizada', '250 g,350 g,500 g,750 g,1 kg', 3500],
    ['Aseo', false, 'Jabón de loza,Jabón de manos,Detergente en polvo,Suavizante,Limpiapisos,Desinfectante,Jabón de baño,Crema dental,Champú,Quitamanchas', 'Individual,Mini,Familiar,Dúo,Recarga', 5800],
    ['Enlatados', false, 'Atún en agua,Atún en aceite,Sardinas,Maíz dulce,Arvejas,Fríjol preparado,Duraznos en almíbar,Tomate pelado,Leche condensada,Champiñones', '80 g,120 g,160 g,250 g,400 g', 5200],
    ['Mecatos', false, 'Papas de limón,Platanitos,Yucas fritas,Chicharrón de maíz,Rosquillas,Galletas de vainilla,Wafer de chocolate,Maní salado,Maíz tostado,Crispetas', '35 g,50 g,70 g,100 g,150 g', 1600]
];
const marcas = ['El Roble', 'Monte Claro', 'La Huerta', 'Buen Camino', 'Cosecha del Valle'];

function crearAzar(semilla) {
    let estado = semilla;
    return (maximo) => {
        estado = (Math.imul(1664525, estado) + 1013904223) >>> 0;
        return Math.floor((estado / 2 ** 32) * maximo);
    };
}

function ean(prefijo, numero) {
    const base = prefijo + String(numero).padStart(4, '0');
    const suma = [...base].reduce((total, cifra, pos) => total + Number(cifra) * (pos % 2 ? 3 : 1), 0);
    return base + ((10 - suma % 10) % 10);
}

function catalogo(id, prefijo, categorias, azar) {
    const productos = [];
    for (const [categoria, perecedero, nombres, tamaños, base] of familias) {
        const idCategoria = categorias.get(categoria);
        if (!idCategoria) throw new Error('Falta la categoría «' + categoria + '» en el negocio.');
        for (const nombre of nombres.split(',')) {
            for (const [indice, tamaño] of tamaños.split(',').entries()) {
                for (const marca of marcas) {
                    const precio = Math.round(base * (0.64 + indice * 0.31 + azar(31) / 100) / 100) * 100;
                    const costo = Math.round(precio * (0.62 + azar(20) / 100) / 50) * 50;
                    const minimo = 3 + azar(10);
                    const stock = azar(12) === 0 ? azar(minimo + 1) : minimo + 5 + azar(105);
                    productos.push({
                        codigo: ean(prefijo, productos.length + 1),
                        nombre: [nombre, marca, tamaño].join(' '),
                        idCategoria, precio, costo, minimo, stock, perecedero: Number(perecedero), id
                    });
                }
            }
        }
    }
    return productos;
}

function historial(productos, ahora, azar) {
    const hoy = Math.floor((ahora - BOGOTA) / SEGUNDOS_DIA) * SEGUNDOS_DIA;
    return Array.from({ length: VENTAS }, (_, indice) => {
        const diasAtras = indice % 90;
        const apertura = 7 * 3600;
        const cierre = 21 * 3600;
        const hora = diasAtras > 0
            ? apertura + azar(cierre - apertura)
            : Math.min(ahora - BOGOTA - hoy, apertura + azar(cierre - apertura));
        const fecha = new Date((hoy - diasAtras * SEGUNDOS_DIA + hora) * 1000)
            .toISOString().slice(0, 19).replace('T', ' ');
        const cantidadLineas = [1, 1, 2, 2, 3, 4][azar(6)];
        const usados = new Set();
        const lineas = Array.from({ length: cantidadLineas }, () => {
            let producto;
            do {
                producto = productos[azar(productos.length)];
            } while (usados.has(producto.codigo));
            usados.add(producto.codigo);
            const cantidad = [1, 1, 1, 2, 3][azar(5)];
            return { producto, cantidad, subtotal: cantidad * producto.precio };
        });
        const total = lineas.reduce((suma, linea) => suma + linea.subtotal, 0);
        const pago = azar(100);
        const metodo = pago < 55 ? 'Efectivo' : pago < 87 ? 'Transferencia' : 'Mixto';
        const efectivo = metodo === 'Efectivo' ? total
            : metodo === 'Mixto' ? Math.round(total * (0.25 + azar(51) / 100) / 100) * 100 : 0;
        const devuelta = efectivo ? (azar(4) ? Math.ceil(efectivo / 1000) * 1000 - efectivo : 0) : null;
        const recibido = efectivo ? efectivo + devuelta : null;
        return { folio: SERIE + String(indice + 1).padStart(5, '0'), fecha, metodo,
            efectivo, transferencia: total - efectivo, total, recibido, devuelta, lineas };
    });
}

async function insertar(db, sql, filas) {
    const inicio = performance.now();
    for (let i = 0; i < filas.length; i += LOTE) {
        const lote = filas.slice(i, i + LOTE);
        const [resultado] = await db.query(sql, [lote]);
        if (resultado.affectedRows !== lote.length) throw new Error('Conteo inesperado en la inserción.');
    }
    return performance.now() - inicio;
}

async function medirLote(db, negocio, prefijo) {
    const [filas] = await db.execute(
        'SELECT (SELECT COUNT(*) FROM productos WHERE id_negocio=? AND codigo_barras LIKE ?) AS productos,'
        + ' (SELECT COUNT(*) FROM ventas WHERE id_negocio=? AND numero_factura LIKE ?) AS ventas,'
        + ' (SELECT COUNT(*) FROM ventas v JOIN detalle_ventas d USING (id_negocio,id_venta)'
        + ' WHERE v.id_negocio=? AND v.numero_factura LIKE ?) AS detalles',
        [negocio, prefijo + '%', negocio, SERIE + '%', negocio, SERIE + '%']
    );
    return filas[0];
}

async function ejecutar() {
    const { values: opciones } = parseArgs({
        options: {
            aplicar: { type: 'boolean' },
            negocio: { type: 'string' },
            administrador: { type: 'string' },
            servidor: { type: 'string' }
        }
    });
    const db = await mysql.createConnection({
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        timezone: '-05:00',
        connectTimeout: 15000,
        ...(process.env.DB_SSL === 'required' ? { ssl: { rejectUnauthorized: false } } : {})
    });
    let transaccion = false;
    try {
        await db.query("SET time_zone = '-05:00'");
        const [[{ uuid, esquema, ahora }]] = await db.query(
            'SELECT @@server_uuid AS uuid, DATABASE() AS esquema, UNIX_TIMESTAMP() AS ahora'
        );
        const servidor = createHash('sha256').update(uuid + '/' + esquema).digest('hex').slice(0, 20);
        if (opciones.aplicar) {
            if (servidor !== opciones.servidor) throw new Error('La huella de MySQL no coincide con el destino confirmado.');
            await db.beginTransaction();
            transaccion = true;
        }
        const [coincidencias] = await db.execute(
            'SELECT n.id_negocio, u.id_usuario, n.nombre, n.slug, n.estado, n.eliminado_en, u.activo, u.id_rol'
            + ' FROM negocios n JOIN usuarios u ON u.id_negocio=n.id_negocio'
            + ' WHERE u.usuario=? AND n.slug=?' + (transaccion ? ' FOR UPDATE' : ''), [USUARIO, SLUG]
        );
        const [cuenta] = coincidencias;
        if (coincidencias.length !== 1 || cuenta.nombre !== NEGOCIO || cuenta.estado !== 'Activo'
            || cuenta.eliminado_en || cuenta.activo !== 1 || cuenta.id_rol !== 1) {
            throw new Error('No se identificó el administrador activo del negocio objetivo.');
        }
        const { id_negocio: id, id_usuario: administrador } = cuenta;
        if (id > 9999999) throw new Error('El identificador no cabe en el prefijo interno EAN-13.');
        const prefijo = '2' + String(id).padStart(7, '0');
        const lotePrevio = await medirLote(db, id, prefijo);
        if (!transaccion) {
            console.log(JSON.stringify({ negocio: cuenta.nombre, id, administrador, servidor, lotePrevio }));
            return;
        }
        if (String(id) !== opciones.negocio || String(administrador) !== opciones.administrador) {
            throw new Error('Los identificadores no coinciden con la consulta previa.');
        }
        if (lotePrevio.productos || lotePrevio.ventas) {
            throw new Error('Se detectó un lote previo o una colisión con los códigos reservados.');
        }

        const [categorias] = await db.execute('SELECT nombre,id_categoria FROM categorias WHERE id_negocio=?', [id]);
        const azar = crearAzar(312026);
        const productos = catalogo(id, prefijo, new Map(categorias.map(c => [c.nombre, c.id_categoria])), azar);
        const ventas = historial(productos, ahora, azar);
        if (productos.length !== PRODUCTOS || ventas.length !== VENTAS) throw new Error('Tamaño de lote incorrecto.');
        const inicio = performance.now();
        const msProductos = await insertar(db,
            'INSERT INTO productos (codigo_barras,descripcion,id_categoria,costo_unitario,precio_venta,stock_actual,stock_minimo,es_perecedero,id_negocio) VALUES ?',
            productos.map(p => [p.codigo,p.nombre,p.idCategoria,p.costo,p.precio,p.stock,p.minimo,p.perecedero,p.id])
        );
        const [productosInsertados] = await db.execute(
            'SELECT codigo_barras,id_producto FROM productos WHERE id_negocio=? AND codigo_barras LIKE ?', [id, prefijo + '%']
        );
        const idsProductos = new Map(productosInsertados.map(p => [p.codigo_barras, p.id_producto]));
        const msVentas = await insertar(db,
            'INSERT INTO ventas (numero_factura,fecha_hora,id_cajero,id_cajero_verificado,metodo_pago,monto_efectivo,monto_transferencia,subtotal,total,monto_recibido,devuelta,id_negocio) VALUES ?',
            ventas.map(v => [v.folio,v.fecha,administrador,administrador,v.metodo,v.efectivo,v.transferencia,v.total,v.total,v.recibido,v.devuelta,id])
        );
        const [ventasInsertadas] = await db.execute(
            'SELECT numero_factura,id_venta FROM ventas WHERE id_negocio=? AND numero_factura LIKE ?', [id, SERIE + '%']
        );
        const idsVentas = new Map(ventasInsertadas.map(v => [v.numero_factura, v.id_venta]));
        const detalles = ventas.flatMap(v => v.lineas.map(({ producto, cantidad, subtotal }) =>
            [id,idsVentas.get(v.folio),idsProductos.get(producto.codigo),cantidad,producto.precio,subtotal,producto.costo]));
        const msDetalles = await insertar(db,
            'INSERT INTO detalle_ventas (id_negocio,id_venta,id_producto,cantidad,precio_unitario,subtotal,costo_historico) VALUES ?',
            detalles
        );
        const comprobacion = await medirLote(db, id, prefijo);
        if (comprobacion.productos !== PRODUCTOS || comprobacion.ventas !== VENTAS || comprobacion.detalles !== detalles.length) {
            throw new Error('Los conteos dentro de la transacción no coinciden.');
        }
        await db.commit();
        transaccion = false;
        const totalMs = performance.now() - inicio;
        console.table([
            { operación: 'Productos', filas: PRODUCTOS, ms: msProductos.toFixed(3) },
            { operación: 'Ventas', filas: VENTAS, ms: msVentas.toFixed(3) },
            { operación: 'Detalles de ventas', filas: detalles.length, ms: msDetalles.toFixed(3) },
            { operación: 'Total de productos + ventas (incluye detalles, verificación y commit)', filas: PRODUCTOS + VENTAS, ms: totalMs.toFixed(3) }
        ]);
    } catch (error) {
        if (transaccion) await db.rollback().catch(() => {});
        throw error;
    } finally {
        await db.end().catch(() => {});
    }
}

ejecutar().catch((error) => {
    console.error(error.sqlMessage ? 'MySQL: ' + error.code : error.message);
    process.exitCode = 1;
});

