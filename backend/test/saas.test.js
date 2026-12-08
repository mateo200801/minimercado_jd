const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes, randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { join } = require('node:path');
const test = require('node:test');

const safeDb = /^(jd_test_[a-z0-9_]+)$/.test(process.env.DB_NAME || '') &&
    process.env.NODE_ENV === 'test' && process.env.DB_HOST === '127.0.0.1';
if (!safeDb) throw new Error('Configura una base local aislada jd_test_*, con NODE_ENV=test, para ejecutar estas pruebas.');

const app = require('../src/app');
const db = require('../src/config/db');

test('Dos negocios, permisos, venta concurrente, historial, suspensión y recuperación', async t => {
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await db.end();
    });
    const url = `http://127.0.0.1:${server.address().port}/api`;
    const suffix = randomBytes(6).toString('hex');
    const password = randomBytes(3).toString('hex');
    const globalPassword = randomBytes(18).toString('hex');
    const globalUser = 'global_' + suffix;

    async function call(path, status, { token, body, headers = {}, method = body ? 'POST' : 'GET' } = {}) {
        const response = await fetch(url + path, {
            method,
            headers: { ...headers, ...(token ? { Authorization: 'Bearer ' + token } : {}),
                ...(body ? { 'Content-Type': 'application/json' } : {}) },
            body: body ? JSON.stringify(body) : undefined
        });
        const data = await response.json();
        assert.equal(response.status, status, method + ' ' + path + ': ' + (data.message || data.error?.message || ''));
        return data;
    }

    const bootstrap = spawn(process.execPath, [join(__dirname, '../scripts/crear-superadministrador.js'), globalUser],
        { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    bootstrap.stdin.end(globalPassword);
    const [bootstrapCode] = await once(bootstrap, 'close');
    assert.equal(bootstrapCode, 0, 'El comando de inicialización debe crear la cuenta global');
    await call('/health', 200);
    await call('/health', 403, { headers: { Origin: 'https://origen-de-prueba.invalid' } });
    await call('/productos', 401);
    const platform = (await call('/plataforma/login', 200, { body: { usuario: globalUser, contrasena: globalPassword } })).token;
    await call('/productos', 401, { token: platform });

    const owner = 'dueno_' + suffix;
    async function register(name, sede = 'Principal', anexarSufijo = true) {
        return (await call('/auth/registro-negocio', 201, {
            body: { nombreNegocio: anexarSufijo ? name + suffix : name, sede,
                nombrePropietario: 'Propietario de prueba', usuario: owner, contrasena: password }
        })).negocio;
    }
    await call('/auth/registro-negocio', 400, {
        body: { nombreNegocio: 'Clave corta ' + suffix, nombrePropietario: 'Propietario de prueba', usuario: owner, contrasena: '1234' }
    });
    const a = await register('Negocio A ');
    const b = await register('Negocio B ');
    const nombreConGuiones = 'Autoservicio 11-11';
    const sede = 'Sede Apartadó ' + suffix;
    const sucursalA = await register(nombreConGuiones, sede, false);
    const sucursalB = await register(nombreConGuiones, sede, false);
    assert.equal(sucursalA.nombre, nombreConGuiones);
    assert.equal(sucursalA.sede, sede);
    assert.equal(sucursalA.slug, ('autoservicio-11-11-sede-apartado-' + suffix));
    assert.equal(sucursalB.slug, sucursalA.slug + '-2');
    const aliasAnterior = 'autoservicio-11-11-sede-apartado-legacy-' + suffix;
    await db.execute('UPDATE negocios SET slug_anterior = ? WHERE id_negocio = ?', [aliasAnterior, a.id_negocio]);
    const access = (business, usuario = owner) => ({ body: { slug: business.slug, usuario, contrasena: password } });
    await call('/auth/login', 403, access(a));
    await call('/plataforma/negocios/' + a.id_negocio, 409, { token: platform, method: 'DELETE' });
    const updateBusiness = (business, estadoAnterior, estado, code = 200) =>
        call(`/plataforma/negocios/${business.id_negocio}/estado`, code,
            { token: platform, method: 'PATCH', body: { estado, estadoAnterior } });
    await updateBusiness(a, 'Pendiente', 'Activo');
    await updateBusiness(b, 'Pendiente', 'Activo');
    await updateBusiness(a, 'Pendiente', 'Activo', 409);

    const tokenA = (await call('/auth/login', 200, access(a))).token;
    const accesoConAlias = (await call('/auth/login', 200, { body: {
        slug: aliasAnterior, usuario: owner, contrasena: password
    } }));
    assert.equal(accesoConAlias.negocio.slug, a.slug);
    assert.equal(accesoConAlias.negocio.sede, 'Principal');
    const tokenB = (await call('/auth/login', 200, access(b))).token;
    await call('/plataforma/negocios', 401, { token: tokenA });
    assert.equal((await call('/plataforma/negocios?q=' + b.slug + '&estado=Activo', 200, { token: platform })).total, 1);
    assert.equal((await call('/plataforma/negocios?q=' + encodeURIComponent(sede), 200, { token: platform })).total, 2);
    assert.ok((await call('/plataforma/resumen', 200, { token: platform })).porEstado.Activo >= 2);

    const categoryA = (await call('/categorias', 201, { token: tokenA, body: { nombre: 'Alimentos' } })).categoria.id_categoria;
    const categoryB = (await call('/categorias', 201, { token: tokenB, body: { nombre: 'Alimentos' } })).categoria.id_categoria;
    await call('/categorias', 409, { token: tokenA, body: { nombre: 'Alimentos' } });
    const barcode = '123-' + suffix;
    const item = { codigo_barras: barcode, descripcion: 'Producto de prueba', costo_unitario: 600,
        precio_venta: 1000, stock_actual: 4, stock_minimo: 2, es_perecedero: 0 };
    const product = (token, category, status = 201) =>
        call('/productos', status, { token, body: { ...item, id_categoria: category } });
    await product(tokenA, categoryB, 400);
    const productA = (await product(tokenA, categoryA)).id;
    const productB = (await product(tokenB, categoryB)).id;
    const productosPagina = await call('/productos?pagina=1', 200, { token: tokenA });
    assert.deepEqual([productosPagina.paginacion.limite, productosPagina.productos.length], [20, 1]);
    assert.deepEqual((await call('/productos?id_negocio=' + b.id_negocio, 200, { token: tokenA })).productos.map(p => p.id_producto), [productA]);
    assert.equal((await call('/productos/codigo/' + barcode, 200, { token: tokenB })).producto.id_producto, productB);

    const cashier = 'cajero_' + suffix;
    const cashierDetails = { nombre: 'Cajero de prueba', usuario: cashier, contrasena: password, permisos: ['pos', 'dashboard'], id_rol: 1 };
    await call('/usuarios', 400, { token: tokenA, body: { ...cashierDetails, contrasena: '1234' } });
    const cashierId = (await call('/usuarios', 201, { token: tokenA, body: cashierDetails })).id;
    const cashierToken = (await call('/auth/login', 200, access(a, cashier))).token;
    await call('/categorias', 403, { token: cashierToken });
    await call('/ventas', 403, { token: cashierToken });
    await call('/usuarios', 403, { token: cashierToken });
    await call('/usuarios/' + cashierId, 404, { token: tokenB, method: 'PUT', body: cashierDetails });
    await call('/plataforma/resumen', 401, { token: cashierToken });

    const sale = { numero_factura: 'FAC-' + randomUUID(), metodo_pago: 'Mixto', monto_efectivo: 1200,
        monto_transferencia: 800, carrito: [{ id_producto: productA, cantidad: 2 }] };
    await call('/ventas', 400, { token: cashierToken, body: { ...sale, carrito: [{ id_producto: productB, cantidad: 2 }] } });
    const send = () => fetch(url + '/ventas', { method: 'POST', headers: {
        Authorization: 'Bearer ' + cashierToken, 'Content-Type': 'application/json' }, body: JSON.stringify(sale) });
    const concurrent = await Promise.all([send(), send()]);
    assert.deepEqual(concurrent.map(result => result.status).sort(), [200, 201]);
    const tickets = await Promise.all(concurrent.map(result => result.json()));
    const [{ ticket }] = tickets;
    assert.equal(tickets[1].ticket.idVenta, ticket.idVenta);
    assert.equal(ticket.total, 2000);
    const stock = async token => Number((await call('/productos/codigo/' + barcode, 200, { token })).producto.stock_actual);
    assert.equal(await stock(tokenA), 2);
    assert.equal(await stock(tokenB), 4);
    await call('/productos/' + productA, 409, { token: tokenA, method: 'PUT', body: { ...item, id_categoria: categoryA, stock_actual: 3, stock_anterior: 4 } });
    await call('/productos/' + productA, 200, { token: tokenA, method: 'PUT', body: { ...item, id_categoria: categoryA, costo_unitario: 900, stock_actual: 4, stock_anterior: 4 } });
    assert.equal(await stock(tokenA), 2);
    await call('/ventas', 409, { token: cashierToken, body: { ...sale, monto_efectivo: 1100 } });
    const ventasPagina = await call('/ventas?pagina=1', 200, { token: tokenA });
    assert.deepEqual([ventasPagina.paginacion.limite, ventasPagina.ventas.length], [20, 1]);
    assert.equal((await call('/ventas', 200, { token: tokenB })).ventas.length, 0);
    assert.equal(Number((await call('/dashboard', 200, { token: cashierToken })).resumen.ventasTotales), 2000);
    assert.equal(Number((await call('/dashboard?id_negocio=' + a.id_negocio, 200, { token: tokenB })).resumen.ventasTotales), 0);
    const { corte } = await call('/corte/detalle?id_cajero=' + cashierId, 200, { token: tokenA });
    assert.equal(Number(corte.efectivo), 1200);
    assert.equal(Number(corte.transferencia), 800);
    assert.equal(Number(corte.gananciaTotal), 800);

    await call('/usuarios/' + cashierId, 200, { token: tokenA, method: 'PUT', body: { ...cashierDetails, contrasena: '', permisos: ['pos'] } });
    await call('/dashboard', 403, { token: cashierToken });
    await call('/usuarios/' + cashierId, 200, { token: tokenA, method: 'DELETE' });
    await call('/productos', 401, { token: cashierToken });
    assert.equal((await call('/ventas', 200, { token: tokenA })).ventas.length, 1);
    await call('/usuarios/' + cashierId + '/activar', 200, { token: tokenA, method: 'PUT' });
    await call('/productos', 401, { token: cashierToken });
    await call('/auth/login', 200, access(a, cashier));

    await updateBusiness(a, 'Activo', 'Suspendido');
    await call('/auth/login', 403, access(a));
    await call('/ventas', 401, { token: tokenA });
    await updateBusiness(a, 'Suspendido', 'Activo');
    await call('/ventas', 401, { token: tokenA });
    const restored = (await call('/auth/login', 200, access(a))).token;
    assert.equal((await call('/ventas', 200, { token: restored })).ventas.length, 1);
    await call('/ventas/' + ticket.idVenta, 404, { token: tokenB, method: 'DELETE' });
    await call('/ventas/' + ticket.idVenta, 200, { token: restored, method: 'DELETE', body: { motivo: 'Prueba de anulación' } });
    assert.equal(await stock(restored), 4);
    assert.equal((await call('/ventas', 200, { token: restored })).ventas[0].estado, 'Anulada');
    assert.equal(Number((await call('/dashboard', 200, { token: restored })).resumen.ventasTotales), 0);

    const cash = { numero_factura: 'FAC-' + randomUUID(), metodo_pago: 'Efectivo', monto_recibido: 2000,
        total_esperado: 1000, carrito: [{ id_producto: productA, cantidad: 1 }] };
    await call('/ventas', 409, { token: restored, body: { ...cash, total_esperado: 500 } });
    assert.equal(await stock(restored), 4);
    await call('/ventas', 201, { token: restored, body: cash });
    const paid = (await call('/ventas', 200, { token: restored })).ventas.find(v => v.numero_factura === cash.numero_factura);
    assert.equal(Number(paid.cambio), 1000);
    assert.equal(await stock(restored), 3);

    const cambiarFechaVenta = (venta, fecha) => db.execute(
        'UPDATE ventas SET fecha_hora = ? WHERE id_negocio = ? AND id_venta = ?',
        [fecha, a.id_negocio, venta.idVenta]);
    await cambiarFechaVenta(ticket, '2026-01-10 00:00:00');
    await cambiarFechaVenta(paid, '2026-01-11 23:59:59');
    const filtrarVentas = filtro => call('/ventas?' + filtro, 200, { token: restored });
    const periodo = await filtrarVentas('fechaInicio=2026-01-10&fechaFin=2026-01-11&pagina=1');
    assert.deepEqual(periodo.ventas.map(v => v.idVenta), [paid.idVenta, ticket.idVenta]);
    assert.equal(periodo.paginacion.total, 2);
    for (const filtro of ['fechaInicio=2026-01-11', 'fecha=2026-01-11',
        'fechaInicio=2026-01-10&fechaFin=2026-01-11&metodo=Efectivo']) {
        assert.deepEqual((await filtrarVentas(filtro)).ventas.map(v => v.idVenta), [paid.idVenta]);
    }
    assert.deepEqual((await filtrarVentas('fechaFin=2026-01-10')).ventas.map(v => v.idVenta), [ticket.idVenta]);
    assert.equal((await filtrarVentas('fechaInicio=2026-01-12&fechaFin=2026-01-12')).paginacion.total, 0);
    assert.equal((await call('/ventas?fechaInicio=2026-01-10&fechaFin=2026-01-11', 200,
        { token: tokenB })).paginacion.total, 0);
    await call('/ventas?fechaInicio=2026-01-11&fechaFin=2026-01-10', 400, { token: restored });
    await call('/ventas?fechaFin=2026-02-30', 400, { token: restored });

    const vendedor = (await call('/auth/login', 200, access(a, cashier))).token;
    const rutaCodigo = '/usuarios/' + cashierId + '/recuperacion';
    await call(rutaCodigo, 401, { method: 'POST' });
    await call(rutaCodigo, 401, { token: platform, method: 'POST' });
    await call(rutaCodigo, 403, { token: vendedor, method: 'POST' });
    await call(rutaCodigo, 404, { token: tokenB, method: 'POST' });
    const { codigo: primero, minutos } = await call(rutaCodigo, 200, { token: restored, method: 'POST' });
    assert.match(primero, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    assert.equal(minutos, 15);
    await call('/auth/login', 200, access(a, cashier));

    const rutaRecuperacion = '/auth/recuperar-vendedor';
    const nueva = 'N' + randomBytes(3).toString('hex').slice(0, 5);
    const datosRecuperacion = { slug: a.slug, usuario: cashier, codigo: primero, contrasena: nueva };
    const [tiempo] = await db.execute('SELECT TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(3), vence) AS segundos FROM codigos_recuperacion WHERE id_negocio = ? AND id_usuario = ?', [a.id_negocio, cashierId]);
    assert.ok(tiempo[0].segundos >= 890 && tiempo[0].segundos <= 900);
    await db.execute('UPDATE codigos_recuperacion SET vence = UTC_TIMESTAMP(3) - INTERVAL 1 SECOND WHERE id_negocio = ? AND id_usuario = ?', [a.id_negocio, cashierId]);
    await call(rutaRecuperacion, 400, { body: datosRecuperacion });
    const { codigo: reemplazado } = await call(rutaCodigo, 200, { token: restored, method: 'POST' });
    const { codigo } = await call(rutaCodigo, 200, { token: restored, method: 'POST' });
    await call(rutaRecuperacion, 400, { body: { ...datosRecuperacion, codigo: reemplazado } });
    const body = { ...datosRecuperacion, slug: ' ' + a.slug.toUpperCase() + ' ', usuario: cashier.toUpperCase(), codigo: ' ' + codigo.toLowerCase().replace('-', ' - ') + ' ' };
    await call(rutaRecuperacion, 400, { body: { ...body, contrasena: '1234' } });
    await call(rutaRecuperacion, 400, { body: { ...body, slug: b.slug } });
    await call(rutaRecuperacion, 400, { body: { ...body, codigo: vendedor } });
    await call('/productos', 401, { token: codigo });
    const enviar = () => fetch(url + rutaRecuperacion, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const recuperaciones = await Promise.all([enviar(), enviar()]);
    assert.deepEqual(recuperaciones.map(res => res.status).sort(), [200, 400]);
    await call(rutaRecuperacion, 400, { body });
    await call('/auth/sesion', 401, { token: vendedor });
    await call('/auth/login', 401, access(a, cashier));
    const vendedorNuevo = (await call('/auth/login', 200, { body: { slug: a.slug, usuario: cashier, contrasena: nueva } })).token;

    const cambioAdmin = '/auth/cambiar-contrasena-admin';
    const claveAdmin = 'A' + randomBytes(3).toString('hex').slice(0, 5);
    const cambio = { actual: password, nueva: claveAdmin };
    await call(cambioAdmin, 401, { body: cambio });
    await call(cambioAdmin, 401, { token: platform, body: cambio });
    await call(cambioAdmin, 403, { token: vendedorNuevo, body: cambio });
    await call(cambioAdmin, 400, { token: restored, body: { ...cambio, actual: 'incorrecta' } });
    await call(cambioAdmin, 400, { token: restored, body: { ...cambio, nueva: '1234' } });
    await call(cambioAdmin, 200, { token: restored, body: { ...cambio, id_negocio: b.id_negocio } });
    await call('/auth/sesion', 401, { token: restored });
    await call('/auth/login', 401, access(a));
    const ownerSession = await call('/auth/login', 200, { body: { slug: a.slug, usuario: owner, contrasena: claveAdmin } });
    await call('/auth/login', 200, access(b));

    const productosPrueba = Array.from({ length: 20 }, (_, index) => [
        `PAGE-${suffix}-${index}`, `Producto de página ${index}`, categoryA, 100, 150, 4, 1, 0, a.id_negocio
    ]);
    const ventasPrueba = Array.from({ length: 20 }, (_, index) => [
        `PAGE-${suffix}-${index}`, cashierId, cashierId, 'Efectivo', 100, 0, 100, 100, 100, 0, a.id_negocio
    ]);
    await db.query('INSERT INTO productos (codigo_barras,descripcion,id_categoria,costo_unitario,precio_venta,stock_actual,stock_minimo,es_perecedero,id_negocio) VALUES ?', [productosPrueba]);
    await db.query('INSERT INTO ventas (numero_factura,id_cajero,id_cajero_verificado,metodo_pago,monto_efectivo,monto_transferencia,subtotal,total,monto_recibido,devuelta,id_negocio) VALUES ?', [ventasPrueba]);
    const catalogoPagina1 = await call('/productos?pagina=1', 200, { token: ownerSession.token });
    const catalogoPagina2 = await call('/productos?pagina=2', 200, { token: ownerSession.token });
    assert.deepEqual([catalogoPagina1.paginacion.limite, catalogoPagina1.paginacion.total,
        catalogoPagina1.productos.length, catalogoPagina2.productos.length], [20, 21, 20, 1]);
    const historialPagina1 = await call('/ventas?pagina=1', 200, { token: ownerSession.token });
    const historialPagina2 = await call('/ventas?pagina=2', 200, { token: ownerSession.token });
    assert.deepEqual([historialPagina1.paginacion.limite, historialPagina1.paginacion.total,
        historialPagina1.ventas.length, historialPagina2.ventas.length], [20, 22, 20, 2]);
    assert.equal((await call('/ventas?pagina=999', 200, { token: ownerSession.token })).paginacion.pagina, 2);
    await db.execute('DELETE FROM ventas WHERE id_negocio = ? AND numero_factura LIKE ?', [a.id_negocio, `PAGE-${suffix}-%`]);
    await db.execute('DELETE FROM productos WHERE id_negocio = ? AND codigo_barras LIKE ?', [a.id_negocio, `PAGE-${suffix}-%`]);

    const eliminar = '/plataforma/negocios/' + a.id_negocio;
    await call(eliminar, 401, { token: tokenB, method: 'DELETE' });
    await call(eliminar, 409, { token: platform, method: 'DELETE' });
    await updateBusiness(a, 'Activo', 'Suspendido');
    const anterior = await call('/plataforma/resumen', 200, { token: platform });
    await call(eliminar, 200, { token: platform, method: 'DELETE' });
    await call(eliminar, 409, { token: platform, method: 'DELETE' });
    await updateBusiness(a, 'Suspendido', 'Activo', 409);
    assert.equal((await call('/plataforma/negocios?q=' + a.slug + '&estado=Suspendido', 200, { token: platform })).total, 0);
    const actual = await call('/plataforma/resumen', 200, { token: platform });
    assert.equal(actual.total, anterior.total - 1);
    assert.equal(actual.porEstado.Suspendido, anterior.porEstado.Suspendido - 1);
    assert.equal(Number(actual.usuarios), Number(anterior.usuarios) - 2);
    await call('/auth/login', 403, { body: { slug: a.slug, usuario: owner, contrasena: claveAdmin } });
    const [[preservadas]] = await db.execute('SELECT COUNT(*) AS total FROM ventas WHERE id_negocio = ?', [a.id_negocio]);
    assert.equal(Number(preservadas.total), 2);
});
