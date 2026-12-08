
import API_URL, { apiFetch } from '../config/api';
import { nombreNegocioVisible } from '../utils/nombreNegocio';
import { useState, useEffect, useCallback, useRef } from 'react';
import Notificaciones from '../components/Notificaciones';
import './PuntoDeVenta.css';

export default function PuntoDeVenta() {
    const [notificacion, setNotificacion] = useState({
        mensaje: '',
        tipo: 'informacion'
    });

    const mostrarNotificacion = (mensaje, tipo = 'informacion') => {
        setNotificacion({ mensaje, tipo });
    };

    const cerrarNotificacion = useCallback(() => {
        setNotificacion({ mensaje: '', tipo: 'informacion' });
    }, []);

    // SESIÓN Y USUARIO ACTIVO
    const sesionGuardada = (() => {
        try {
            return JSON.parse(localStorage.getItem('sesion_pos') || '{}');
        } catch {
            return {};
        }
    })();

    const nombreNegocio = nombreNegocioVisible(sesionGuardada.negocio);
    const usuarioActivo = sesionGuardada.usuario || sesionGuardada;
    const idCajero = usuarioActivo.id_usuario || usuarioActivo.id || 1;
    const nombreCajero = usuarioActivo.nombre || 'Administrador';
    const esAdmin =
        Number(usuarioActivo.id_rol) === 1 ||
        usuarioActivo.rol?.toUpperCase() === 'ADMIN';

    const claveCarrito = `carrito_pos_${idCajero}`;
    const claveTickets = `tickets_pos_${idCajero}`;

    const [busqueda, setBusqueda] = useState('');
    const [productosDisponibles, setProductosDisponibles] = useState([]);
    const [cantidadesEditando, setCantidadesEditando] = useState({});

    // ESTADOS DEL COBRO
    const [mostrarModalCobro, setMostrarModalCobro] = useState(false);
    const [metodoPago, setMetodoPago] = useState('Efectivo');
    const [montoRecibido, setMontoRecibido] = useState('');
    const [montoEfectivoMixto, setMontoEfectivoMixto] = useState('');
    const [montoTransferenciaMixto, setMontoTransferenciaMixto] = useState('');
    const [procesandoCobro, setProcesandoCobro] = useState(false);
    const cobroEnCurso = useRef(false);

    // ESTADOS DEL MODAL DE PENDIENTES
    const [mostrarModalPendiente, setMostrarModalPendiente] = useState(false);
    const [nombrePendiente, setNombrePendiente] = useState('');

    // LIMPIAR FORMULARIO DE PAGO
    function limpiarFormularioCobro() {
        setMontoRecibido('');
        setMontoEfectivoMixto('');
        setMontoTransferenciaMixto('');
        setMetodoPago('Efectivo');
    }

    // RECUPERAR TODOS LOS TICKETS
    const [estadoTickets, setEstadoTickets] = useState(() => {
        try {
            const guardados = localStorage.getItem(claveTickets);

            if (guardados) {
                const datos = JSON.parse(guardados);

                if (
                    Array.isArray(datos.tickets) &&
                    datos.tickets.length > 0
                ) {
                    const ticketsValidos = datos.tickets.map((ticket, index) => {
                        const nombreAnterior = String(ticket.nombre || '');

                        const nombreCliente =
                            ticket.nombreCliente ||
                            (
                                nombreAnterior &&
                                !/^Ticket \d+$/i.test(nombreAnterior)
                                    ? nombreAnterior
                                    : ''
                            );

                        return {
                            id: ticket.id ?? index + 1,
                            nombreCliente,
                            carrito: Array.isArray(ticket.carrito)
                                ? ticket.carrito
                                : []
                        };
                    });

                    const activoExiste = ticketsValidos.some(
                        ticket => ticket.id === datos.ticketActivoId
                    );

                    return {
                        tickets: ticketsValidos,
                        ticketActivoId: activoExiste
                            ? datos.ticketActivoId
                            : ticketsValidos[0].id,
                        siguienteId: Math.max(
                            Number(datos.siguienteId) || 1,
                            ...ticketsValidos.map(ticket => Number(ticket.id) + 1)
                        )
                    };
                }
            }

            const carritoAnterior = localStorage.getItem(claveCarrito);
            const productosAnteriores = carritoAnterior
                ? JSON.parse(carritoAnterior)
                : [];

            return {
                tickets: [{
                    id: 1,
                    nombreCliente: '',
                    carrito: Array.isArray(productosAnteriores)
                        ? productosAnteriores
                        : []
                }],
                ticketActivoId: 1,
                siguienteId: 2
            };
        } catch (error) {
            console.error('Error al recuperar los tickets:', error);

            return {
                tickets: [{
                    id: 1,
                    nombreCliente: '',
                    carrito: []
                }],
                ticketActivoId: 1,
                siguienteId: 2
            };
        }
    });

    // IDENTIFICAR EL TICKET ACTIVO
    const tickets = estadoTickets.tickets;
    const ticketActivoId = estadoTickets.ticketActivoId;

    const ticketActivo = tickets.find(
        ticket => ticket.id === ticketActivoId
    );

    const numeroTicketActivo = Math.max(
        1,
        tickets.findIndex(ticket => ticket.id === ticketActivoId) + 1
    );

    const nombreVisibleTicket = (ticket, indice) =>
        ticket.nombreCliente?.trim() || `Ticket ${indice + 1}`;

    const carrito = ticketActivo?.carrito || [];

    // MODIFICAR SOLAMENTE EL CARRITO ACTIVO
    const setCarrito = (actualizacion) => {
        setEstadoTickets(prev => ({
            ...prev,
            tickets: prev.tickets.map(ticket =>
                ticket.id === prev.ticketActivoId
                    ? {
                        ...ticket,
                        carrito: typeof actualizacion === 'function'
                            ? actualizacion(ticket.carrito)
                            : actualizacion
                    }
                    : ticket
            )
        }));
    };

    // CAMBIAR EL NOMBRE DEL CLIENTE DEL TICKET ACTIVO
    const cambiarNombreCliente = (nuevoNombre) => {
        setEstadoTickets(prev => ({
            ...prev,
            tickets: prev.tickets.map(ticket =>
                ticket.id === prev.ticketActivoId
                    ? {
                        ...ticket,
                        nombreCliente: nuevoNombre
                    }
                    : ticket
            )
        }));
    };

    // ABRIR VENTANA PARA MARCAR COMO PENDIENTE
    const abrirModalPendiente = () => {
        if (procesandoCobro) return;

        setNombrePendiente(ticketActivo?.nombreCliente || '');
        setMostrarModalPendiente(true);
    };

    // GUARDAR NOMBRE DEL CLIENTE
    const guardarTicketPendiente = () => {
        const nombre = nombrePendiente.trim();

        if (!nombre) {
            mostrarNotificacion(
                'Escribe el nombre del cliente para guardar el pendiente.',
                'advertencia'
            );
            return;
        }

        cambiarNombreCliente(nombre);
        setMostrarModalPendiente(false);
        setNombrePendiente('');

        mostrarNotificacion(
            'Ticket marcado como pendiente correctamente.',
            'exito'
        );
    };

    // CREAR UN TICKET NUEVO
    const crearTicket = () => {
        if (procesandoCobro) return;

        const nuevoId = estadoTickets.siguienteId;

        setEstadoTickets(prev => ({
            tickets: [
                ...prev.tickets,
                {
                    id: nuevoId,
                    nombreCliente: '',
                    carrito: []
                }
            ],
            ticketActivoId: nuevoId,
            siguienteId: nuevoId + 1
        }));

        setCantidadesEditando({});
        setBusqueda('');
        limpiarFormularioCobro();

        mostrarNotificacion('Nuevo ticket creado.', 'exito');
    };

    // CAMBIAR DE TICKET
    const seleccionarTicket = (id) => {
        if (procesandoCobro || id === ticketActivoId) return;

        setEstadoTickets(prev => ({
            ...prev,
            ticketActivoId: id
        }));

        setCantidadesEditando({});
        setBusqueda('');
        setMostrarModalCobro(false);
        setMostrarModalPendiente(false);
        limpiarFormularioCobro();
    };

    // CERRAR UN TICKET
    const cerrarTicket = (id) => {
        if (procesandoCobro) return;

        const ticket = tickets.find(item => item.id === id);

        if (!ticket) return;

        if (ticket.carrito.length > 0) {
            mostrarNotificacion(
                'Este ticket todavía tiene productos. Cóbralos o retíralos antes de cerrarlo.',
                'advertencia'
            );
            return;
        }

        setEstadoTickets(prev => {
            const indice = prev.tickets.findIndex(item => item.id === id);

            let nuevosTickets = prev.tickets.filter(
                item => item.id !== id
            );

            let nuevoActivo = prev.ticketActivoId;
            let siguienteId = prev.siguienteId;

            if (nuevosTickets.length === 0) {
                nuevosTickets = [{
                    id: siguienteId,
                    nombreCliente: '',
                    carrito: []
                }];

                nuevoActivo = siguienteId;
                siguienteId++;
            } else if (prev.ticketActivoId === id) {
                const nuevoIndice = Math.min(
                    indice,
                    nuevosTickets.length - 1
                );

                nuevoActivo = nuevosTickets[nuevoIndice].id;
            }

            return {
                tickets: nuevosTickets,
                ticketActivoId: nuevoActivo,
                siguienteId
            };
        });

        setCantidadesEditando({});
        setBusqueda('');
        setMostrarModalCobro(false);
        setMostrarModalPendiente(false);
        limpiarFormularioCobro();

        mostrarNotificacion('Ticket cerrado correctamente.', 'informacion');
    };

    // GUARDAR TODOS LOS TICKETS
    useEffect(() => {
        try {
            localStorage.setItem(
                claveTickets,
                JSON.stringify(estadoTickets)
            );
        } catch (error) {
            console.error('Error al guardar los tickets:', error);
            const aviso = window.setTimeout(() => setNotificacion({
                mensaje: 'No fue posible guardar los tickets en el navegador.',
                tipo: 'error'
            }));
            return () => window.clearTimeout(aviso);
        }
    }, [estadoTickets, claveTickets]);

 // CARGAR PRODUCTOS
const cargarProductos = useCallback(() => {
    const sesion = JSON.parse(
        localStorage.getItem('sesion_pos') || '{}'
    );

    const token = sesion.token;

    if (!token) {
        console.error('No se encontró el token de autenticación.');
        return;
    }

    apiFetch(`${API_URL}/api/productos`, {
        headers: {
            Authorization: `Bearer ${token}`
        }
    })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                setProductosDisponibles(data.productos);
            } else {
                console.error(
                    'No fue posible cargar los productos:',
                    data.message || data.error
                );
            }
        })
        .catch(err => console.error('Error al cargar productos:', err));
}, []);

    useEffect(() => {
        cargarProductos();
    }, [cargarProductos]);

    // BUSCADOR
    const textoBusqueda = busqueda.trim().toLowerCase();
    const sugerencias = textoBusqueda ? productosDisponibles.filter(producto =>
        String(producto.descripcion || '').toLowerCase().includes(textoBusqueda) ||
        String(producto.codigo_barras || '').toLowerCase().includes(textoBusqueda)
    ) : [];

    // AGREGAR PRODUCTO
    const agregarAlCarrito = (prod) => {
        if (Number(prod.stock_actual) <= 0) {
            mostrarNotificacion(
                '¡No hay stock disponible de este producto!',
                'advertencia'
            );
            return;
        }

        const existe = carrito.find(
            item => item.id_producto === prod.id_producto
        );

        if (existe) {
            if (Number(existe.cantidad) >= Number(prod.stock_actual)) {
                mostrarNotificacion(
                    'No puedes agregar más de la cantidad disponible en stock.',
                    'advertencia'
                );
                return;
            }

            setCarrito(prev => prev.map(item =>
                item.id_producto === prod.id_producto
                    ? {
                        ...item,
                        cantidad: Number(item.cantidad) + 1,
                        subtotal:
                            (Number(item.cantidad) + 1) *
                            Number(item.precio_venta)
                    }
                    : item
            ));
        } else {
            setCarrito(prev => [...prev, {
                id_producto: prod.id_producto,
                codigo_barras: prod.codigo_barras || 'N/A',
                descripcion: prod.descripcion,
                precio_venta: Number(prod.precio_venta),
                cantidad: 1,
                subtotal: Number(prod.precio_venta),
                stock_actual: Number(prod.stock_actual)
            }]);
        }

        setBusqueda('');
    };

    // CAMBIAR CANTIDAD
    const cambiarCantidad = (id_producto, nuevaCantidad) => {
        const cantidadInt = parseInt(nuevaCantidad, 10);

        if (!Number.isInteger(cantidadInt) || cantidadInt < 1) {
            mostrarNotificacion(
                'La cantidad mínima es 1. Usa la papelera para quitar el producto.',
                'advertencia'
            );
            return false;
        }

        const itemActual = carrito.find(
            item => item.id_producto === id_producto
        );

        const productoBase = productosDisponibles.find(
            p => p.id_producto === id_producto
        );

        const stockDisponible =
            productoBase?.stock_actual ?? itemActual?.stock_actual;

        if (
            stockDisponible !== undefined &&
            cantidadInt > Number(stockDisponible)
        ) {
            mostrarNotificacion(
                `Stock insuficiente. Solo hay ${stockDisponible} unidades disponibles.`,
                'advertencia'
            );
            return false;
        }

        setCarrito(prev => prev.map(item =>
            item.id_producto === id_producto
                ? {
                    ...item,
                    cantidad: cantidadInt,
                    subtotal: cantidadInt * Number(item.precio_venta)
                }
                : item
        ));

        setCantidadesEditando(prev => ({
            ...prev,
            [id_producto]: String(cantidadInt)
        }));

        return true;
    };

    // ELIMINAR PRODUCTO DEL TICKET
    const eliminarDelCarrito = (id_producto) => {
        setCarrito(prev =>
            prev.filter(item => item.id_producto !== id_producto)
        );

        setCantidadesEditando(prev => {
            const nuevas = { ...prev };
            delete nuevas[id_producto];
            return nuevas;
        });

        mostrarNotificacion(
            'Producto eliminado del ticket.',
            'informacion'
        );
    };

    const totalPagar = carrito.reduce(
        (acc, item) => acc + Number(item.subtotal || 0),
        0
    );

    const parseMonto = (valor) =>
        parseFloat(String(valor).replace(',', '.')) || 0;

    const dineroIngresado = parseMonto(montoRecibido);
    const cambio = dineroIngresado - totalPagar;

    // ESCAPAR TEXTO PARA EL TICKET
    const escaparHtmlTicket = (valor) =>
        String(valor ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');

    // PREPARAR E IMPRIMIR TICKET
    const imprimirTicket = (
        ventana,
        numeroFactura,
        productos,
        total,
        metodo,
        efectivo,
        transferencia,
        recibido,
        cambioDevuelto
    ) => {
        if (!ventana || ventana.closed) return;

        const fecha = new Date().toLocaleString('es-CO', {
            timeZone: 'America/Bogota',
            dateStyle: 'short',
            timeStyle: 'medium'
        });

        const filas = productos.map(item => `
            <tr>
                <td>${escaparHtmlTicket(item.cantidad)}</td>
                <td>${escaparHtmlTicket(item.descripcion)}</td>
                <td class="derecha">
                    $${Number(item.subtotal).toLocaleString('es-CO')}
                </td>
            </tr>
        `).join('');

        let detallePago;

        if (metodo === 'Mixto') {
            detallePago = `
                <div class="fila">
                    <span>Efectivo</span>
                    <strong>$${Number(efectivo).toLocaleString('es-CO')}</strong>
                </div>
                <div class="fila">
                    <span>Transferencia</span>
                    <strong>$${Number(transferencia).toLocaleString('es-CO')}</strong>
                </div>
            `;
        } else if (metodo === 'Efectivo') {
            detallePago = `
                <div class="fila">
                    <span>Recibido</span>
                    <strong>$${Number(recibido).toLocaleString('es-CO')}</strong>
                </div>
                <div class="fila">
                    <span>Cambio</span>
                    <strong>$${Number(cambioDevuelto).toLocaleString('es-CO')}</strong>
                </div>
            `;
        } else {
            detallePago = `
                <div class="fila">
                    <span>Pago por transferencia</span>
                    <strong>$${Number(total).toLocaleString('es-CO')}</strong>
                </div>
            `;
        }

        ventana.document.write(`
            <!DOCTYPE html>
            <html lang="es">
            <head>
                <meta charset="UTF-8">
                <title>Ticket ${escaparHtmlTicket(numeroFactura)}</title>
                <style>
                    * { box-sizing: border-box; }
                    body {
                        font-family: Arial, sans-serif;
                        width: 300px;
                        margin: 15px auto;
                        padding: 8px;
                        color: #111827;
                        font-size: 12px;
                    }
                    h2 {
                        text-align: center;
                        font-size: 19px;
                        margin: 0 0 4px;
                        letter-spacing: 1px;
                    }
                    .centro { text-align: center; }
                    .muted { color: #64748b; }
                    .linea {
                        border-top: 1px dashed #94a3b8;
                        margin: 12px 0;
                    }
                    .datos p { margin: 5px 0; }
                    table {
                        width: 100%;
                        border-collapse: collapse;
                        margin-top: 8px;
                    }
                    th {
                        border-bottom: 1px solid #cbd5e1;
                        padding: 7px 2px;
                        text-align: left;
                    }
                    td {
                        padding: 7px 2px;
                        vertical-align: top;
                    }
                    .derecha { text-align: right; }
                    .fila {
                        display: flex;
                        justify-content: space-between;
                        gap: 10px;
                        margin: 7px 0;
                    }
                    .total {
                        display: flex;
                        justify-content: space-between;
                        font-size: 17px;
                        font-weight: bold;
                        margin-top: 12px;
                    }
                    .gracias {
                        text-align: center;
                        margin-top: 20px;
                        font-weight: bold;
                    }
                    @media print {
                        body { margin: 0 auto; }
                    }
                </style>
            </head>
            <body>
                <h2>${escaparHtmlTicket(nombreNegocio)}</h2>
                <div class="centro muted">Comprobante de venta</div>
                <div class="linea"></div>

                <div class="datos">
                    <p><strong>Factura:</strong> ${escaparHtmlTicket(numeroFactura)}</p>
                    <p><strong>Fecha:</strong> ${escaparHtmlTicket(fecha)}</p>
                    <p><strong>Cajero:</strong> ${escaparHtmlTicket(nombreCajero)}</p>
                    <p><strong>Pago:</strong> ${escaparHtmlTicket(metodo)}</p>
                </div>

                <div class="linea"></div>

                <table>
                    <thead>
                        <tr>
                            <th>Cant.</th>
                            <th>Producto</th>
                            <th class="derecha">Importe</th>
                        </tr>
                    </thead>
                    <tbody>${filas}</tbody>
                </table>

                <div class="linea"></div>
                ${detallePago}

                <div class="linea"></div>
                <div class="total">
                    <span>TOTAL</span>
                    <span>$${Number(total).toLocaleString('es-CO')}</span>
                </div>

                <div class="linea"></div>
                <div class="gracias">¡Gracias por su compra!</div>
            </body>
            </html>
        `);

        ventana.document.close();
        ventana.focus();
        ventana.print();
    };

    // CONFIRMAR Y REGISTRAR COBRO
    const confirmarCobro = async (conImpresion = false) => {
        if (cobroEnCurso.current) return;

        if (carrito.length === 0) {
            mostrarNotificacion(
                'El carrito está vacío.',
                'advertencia'
            );
            return;
        }

        if (metodoPago === 'Efectivo') {
            if (montoRecibido === '') {
                mostrarNotificacion(
                    'Ingresa el dinero entregado por el cliente.',
                    'advertencia'
                );
                return;
            }

            if (dineroIngresado < totalPagar) {
                mostrarNotificacion(
                    'El dinero recibido es insuficiente.',
                    'advertencia'
                );
                return;
            }
        }

        let efectivoFinal = totalPagar;
        let transferenciaFinal = 0;

        if (metodoPago === 'Efectivo') {
            efectivoFinal = dineroIngresado;
        } else if (metodoPago === 'Transferencia') {
            efectivoFinal = 0;
            transferenciaFinal = totalPagar;
        } else if (metodoPago === 'Mixto') {
            efectivoFinal = parseMonto(montoEfectivoMixto);
            transferenciaFinal = parseMonto(montoTransferenciaMixto);

            if (
                efectivoFinal < 0 ||
                transferenciaFinal < 0 ||
                Math.round((efectivoFinal + transferenciaFinal) * 100) !== Math.round(totalPagar * 100)
            ) {
                mostrarNotificacion(
                    'La suma del efectivo y transferencia debe coincidir con el total.',
                    'advertencia'
                );
                return;
            }
        }

        const carritoCobrado = [...carrito];
        const totalCobrado = totalPagar;
        const metodoCobrado = metodoPago;
        const ticketCobradoId = ticketActivoId;

        let ventanaImpresion = null;

        if (conImpresion) {
            ventanaImpresion = window.open(
                '',
                '_blank',
                'width=420,height=680'
            );

            if (!ventanaImpresion) {
                mostrarNotificacion(
                    'El navegador bloqueó la ventana. Permite las ventanas emergentes o registra sin imprimir.',
                    'advertencia'
                );
                return;
            }
        }

        const claveCobro = `${claveTickets}:cobro:${ticketCobradoId}`;
        cobroEnCurso.current = true;
        setProcesandoCobro(true);

        try {
            const numeroFactura = localStorage.getItem(claveCobro) || 'FAC-' + crypto.randomUUID();
            localStorage.setItem(claveCobro, numeroFactura);

            const sesion = JSON.parse(
    localStorage.getItem('sesion_pos') || '{}'
);

const token = sesion.token;

if (!token) {
    throw new Error('No se encontró la sesión de usuario. Inicia sesión nuevamente.');
}

const response = await apiFetch(`${API_URL}/api/ventas`, {
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
    },
                body: JSON.stringify({
                    numero_factura: numeroFactura,
                    total_esperado: totalCobrado,
                    metodo_pago: metodoCobrado,
                    monto_efectivo: efectivoFinal,
                    monto_transferencia: transferenciaFinal,
                    monto_recibido: metodoCobrado === 'Mixto'
                        ? totalCobrado
                        : dineroIngresado,
                    devuelta: metodoCobrado === 'Efectivo' && cambio > 0
                        ? cambio
                        : 0,
                    carrito: carritoCobrado
                })
            });

            const data = await response.json();

            if (!response.ok || !data.success) {
                if (response.status === 400) localStorage.removeItem(claveCobro);
                throw new Error(
                    data.message || 'No fue posible registrar la venta.'
                );
            }

            if (conImpresion && ventanaImpresion) {
                try {
                imprimirTicket(
                    ventanaImpresion,
                    numeroFactura,
                    carritoCobrado,
                    totalCobrado,
                    metodoCobrado,
                    efectivoFinal,
                    transferenciaFinal,
                    dineroIngresado,
                    metodoCobrado === 'Efectivo' && cambio > 0
                        ? cambio
                        : 0
                    );
                } catch {
                    ventanaImpresion.close();
                }
            }

            mostrarNotificacion(
                conImpresion
                    ? '¡Venta registrada! Preparando el ticket.'
                    : '¡Venta registrada correctamente, sin imprimir!',
                'exito'
            );

            window.dispatchEvent(
                new Event('inventario:actualizado')
            );

            // ELIMINAR EL TICKET QUE SE COBRÓ.
            // LOS NÚMEROS VISIBLES SE REORGANIZAN AUTOMÁTICAMENTE.
            setEstadoTickets(prev => {
                let nuevosTickets = prev.tickets.filter(
                    ticket => ticket.id !== ticketCobradoId
                );

                let nuevoActivo = prev.ticketActivoId;
                let siguienteId = prev.siguienteId;

                if (nuevosTickets.length === 0) {
                    nuevosTickets = [{
                        id: siguienteId,
                        nombreCliente: '',
                        carrito: []
                    }];

                    nuevoActivo = siguienteId;
                    siguienteId++;
                } else if (prev.ticketActivoId === ticketCobradoId) {
                    nuevoActivo = nuevosTickets[0].id;
                }

                return {
                    tickets: nuevosTickets,
                    ticketActivoId: nuevoActivo,
                    siguienteId
                };
            });

            localStorage.removeItem(claveCobro);
            setCantidadesEditando({});
            setMostrarModalCobro(false);
            setMostrarModalPendiente(false);
            limpiarFormularioCobro();

            cargarProductos();

        } catch (error) {
            if (ventanaImpresion && !ventanaImpresion.closed) {
                ventanaImpresion.close();
            }

            console.error('Error al registrar venta:', error);

            mostrarNotificacion(
                error.message || 'Error de conexión con el servidor.',
                'error'
            );
        } finally {
            cobroEnCurso.current = false;
            setProcesandoCobro(false);
        }
    };

    return (
        <div className="punto-venta" style={{
            fontFamily: 'Segoe UI, sans-serif',
            background: '#eef2f5',
            height: '100vh',
            display: 'flex',
            flexDirection: 'column',
            position: 'relative'
        }}>
            <Notificaciones
                mensaje={notificacion.mensaje}
                tipo={notificacion.tipo}
                onCerrar={cerrarNotificacion}
            />

            {/* ENCABEZADO */}
            <div className="pv-encabezado" style={{
                background: '#1f3b58',
                color: 'white',
                padding: '12px 20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
            }}>
                <h2 style={{ margin: 0, fontSize: '18px' }}>
                    🛒 Punto de Venta
                </h2>

                <span style={{
                    fontSize: '14px',
                    background: '#2c5282',
                    padding: '5px 10px',
                    borderRadius: '4px'
                }}>
                    {esAdmin ? 'Administrador:' : 'Cajero:'}
                    {' '}
                    <strong>{nombreCajero}</strong>
                </span>
            </div>

            {/* BUSCADOR */}
            <div className="pv-buscador" style={{
                padding: '15px 20px',
                background: 'white',
                margin: '15px',
                borderRadius: '6px',
                boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
                position: 'relative'
            }}>
                <div style={{
                    display: 'flex',
                    gap: '10px',
                    alignItems: 'center'
                }}>
                    <label htmlFor="pv-busqueda" style={{ fontWeight: 'bold', color: '#1f3b58' }}>
                        Buscar Producto:
                    </label>

                    <input
                        id="pv-busqueda"
                        className="pv-input"
                        type="text"
                        autoComplete="off" autoCapitalize="none" spellCheck={false}
                        value={busqueda}
                        onChange={event => setBusqueda(event.target.value)}
                        onKeyDown={event => {
                            if (event.key !== 'Enter') return;
                            const exacto = sugerencias.find(producto => String(producto.codigo_barras || '').toLowerCase() === textoBusqueda);
                            const producto = exacto || (sugerencias.length === 1 ? sugerencias[0] : null);
                            if (producto) agregarAlCarrito(producto);
                        }}
                        placeholder="Escribe el nombre o código de barras..."
                        style={{
                            flex: 1,
                            padding: '8px',
                            border: '1px solid #cbd5e1',
                            borderRadius: '4px',
                            fontSize: '15px'
                        }}
                    />
                </div>

                {sugerencias.length > 0 && (
                    <div className="pv-lista-sugerencias" style={{
                        position: 'absolute',
                        top: '100%',
                        left: '15px',
                        right: '15px',
                        background: 'white',
                        border: '1px solid #cbd5e1',
                        borderRadius: '4px',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
                        zIndex: 99,
                        maxHeight: '200px',
                        overflowY: 'auto'
                    }}>
                        {sugerencias.map(prod => (
                            <button type="button"
                                className="pv-producto-sugerido"
                                key={prod.id_producto}
                                onClick={() => agregarAlCarrito(prod)}
                                style={{
                                    width: '100%',
                                    textAlign: 'left',
                                    padding: '10px 15px',
                                    border: 0,
                                    borderBottom: '1px solid #f1f5f9',
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    cursor: 'pointer',
                                    background: '#fff'
                                }}
                                onMouseEnter={e =>
                                    e.currentTarget.style.background = '#f1f5f9'
                                }
                                onMouseLeave={e =>
                                    e.currentTarget.style.background = '#fff'
                                }
                            >
                                <span>
                                    <strong>{prod.descripcion}</strong>
                                    {' '}(Código: {prod.codigo_barras})
                                </span>

                                <span style={{
                                    color: '#16a34a',
                                    fontWeight: 'bold'
                                }}>
                                    ${prod.precio_venta} | Stock: {prod.stock_actual}
                                </span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* PESTAÑAS DE TICKETS */}
            <div className="pv-pestanas-tickets">
                {tickets.map((ticket, index) => (
                    <div
                        key={ticket.id}
                        className={`pv-pestana-ticket ${
                            ticket.id === ticketActivoId ? 'activa' : ''
                        }`}
                    >
                        <button
                            type="button"
                            className="pv-ticket-seleccionar"
                            onClick={() => seleccionarTicket(ticket.id)}
                            disabled={procesandoCobro}
                        >
                            {nombreVisibleTicket(ticket, index)}
                        </button>

                        <button
                            type="button"
                            className="pv-ticket-cerrar"
                            title={`Cerrar ${nombreVisibleTicket(ticket, index)}`}
                            onClick={() => cerrarTicket(ticket.id)}
                            disabled={procesandoCobro}
                        >
                            ×
                        </button>
                    </div>
                ))}

                <button
                    type="button"
                    className="pv-ticket-nuevo"
                    onClick={crearTicket}
                    disabled={procesandoCobro}
                    title="Crear nuevo ticket"
                >
                    +
                </button>
            </div>

            {/* TABLA DEL TICKET */}
            <div style={{
                flex: 1,
                margin: '0 15px 15px',
                background: 'white',
                borderRadius: '6px',
                boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                minHeight: 0
            }}>
                {/* ENCABEZADO DEL TICKET Y BOTÓN DE PENDIENTE */}
                <div style={{
                    background: '#1f3b58',
                    color: 'white',
                    padding: '10px 15px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    flexWrap: 'wrap'
                }}>
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        flexWrap: 'wrap'
                    }}>
                        <strong style={{ fontSize: '14px' }}>
                            {ticketActivo?.nombreCliente?.trim()
                                ? ticketActivo.nombreCliente
                                : `Ticket ${numeroTicketActivo}`}
                        </strong>

                        {ticketActivo?.nombreCliente?.trim() && (
                            <span style={{
                                background: '#d97706',
                                color: 'white',
                                padding: '4px 9px',
                                borderRadius: '20px',
                                fontSize: '11px',
                                fontWeight: 'bold'
                            }}>
                                PENDIENTE
                            </span>
                        )}
                    </div>

                    <button
                        type="button"
                        onClick={abrirModalPendiente}
                        disabled={procesandoCobro}
                        style={{
                            background: ticketActivo?.nombreCliente?.trim()
                                ? '#475569'
                                : '#d97706',
                            color: 'white',
                            border: 'none',
                            padding: '8px 13px',
                            borderRadius: '6px',
                            fontWeight: 'bold',
                            fontSize: '13px',
                            cursor: procesandoCobro ? 'not-allowed' : 'pointer',
                            opacity: procesandoCobro ? 0.6 : 1
                        }}
                    >
                        {ticketActivo?.nombreCliente?.trim()
                            ? '✏️ Cambiar nombre'
                            : '⏳ Pendiente'}
                    </button>
                </div>

                <div className="pv-tabla" style={{ flex: 1, overflowY: 'auto' }}>
                    <table aria-label="Productos del ticket" role="table" style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        textAlign: 'left',
                        fontSize: '14px'
                    }}>
                        <thead role="rowgroup">
                            <tr role="row" style={{
                                background: '#f1f5f9',
                                borderBottom: '2px solid #cbd5e1'
                            }}>
                                <th scope="col" role="columnheader" style={{ padding: '10px' }}>Código</th>
                                <th scope="col" role="columnheader" style={{ padding: '10px' }}>Descripción</th>
                                <th scope="col" role="columnheader" style={{ padding: '10px' }}>Precio Venta</th>
                                <th scope="col" role="columnheader" style={{ padding: '10px' }}>Cantidad</th>
                                <th scope="col" role="columnheader" style={{ padding: '10px' }}>Importe</th>
                                <th scope="col" role="columnheader" style={{ padding: '10px' }}>Eliminar</th>
                            </tr>
                        </thead>

                        <tbody role="rowgroup">
                            {carrito.length === 0 ? (
                                <tr role="row">
                                    <td role="cell" colSpan="6" style={{
                                        textAlign: 'center',
                                        padding: '40px',
                                        color: '#64748b'
                                    }}>
                                        El carrito está vacío. Usa el buscador superior para agregar productos.
                                    </td>
                                </tr>
                            ) : (
                                carrito.map(item => (
                                    <tr className="pv-linea" role="row"
                                        key={item.id_producto}
                                        style={{
                                            borderBottom: '1px solid #e2e8f0'
                                        }}
                                    >
                                        <td role="cell" className="pv-linea-codigo" data-label="Código" style={{ padding: '10px' }}>
                                            {item.codigo_barras || '—'}
                                        </td>

                                        <td role="cell" className="pv-linea-nombre" style={{ padding: '10px' }}>
                                            {item.descripcion}
                                        </td>

                                        <td role="cell" className="pv-linea-precio" data-label="Precio" style={{ padding: '10px' }}>
                                            ${Number(item.precio_venta).toFixed(2)}
                                        </td>

                                        <td role="cell" className="pv-linea-cantidad" data-label="Cantidad" style={{ padding: '10px' }}>
                                            <div style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: '5px'
                                            }}>
                                                <button
                                                    type="button"
                                                    aria-label={`Reducir cantidad de ${item.descripcion}`}
                                                    onClick={() => cambiarCantidad(
                                                        item.id_producto,
                                                        Number(item.cantidad) - 1
                                                    )}
                                                >
                                                    -
                                                </button>

                                                <input
                                                    type="number"
                                                    aria-label={`Cantidad de ${item.descripcion}`}
                                                    min="1"
                                                    value={
                                                        cantidadesEditando[item.id_producto] ??
                                                        String(item.cantidad)
                                                    }
                                                    onChange={e =>
                                                        setCantidadesEditando(prev => ({
                                                            ...prev,
                                                            [item.id_producto]: e.target.value
                                                        }))
                                                    }
                                                    onBlur={() => {
                                                        const valor =
                                                            cantidadesEditando[item.id_producto];

                                                        if (
                                                            valor === undefined ||
                                                            valor.trim() === ''
                                                        ) {
                                                            setCantidadesEditando(prev => ({
                                                                ...prev,
                                                                [item.id_producto]: String(item.cantidad)
                                                            }));
                                                            return;
                                                        }

                                                        const actualizado = cambiarCantidad(
                                                            item.id_producto,
                                                            valor
                                                        );

                                                        if (!actualizado) {
                                                            setCantidadesEditando(prev => ({
                                                                ...prev,
                                                                [item.id_producto]: String(item.cantidad)
                                                            }));
                                                        }
                                                    }}
                                                    onKeyDown={e => {
                                                        if (e.key === 'Enter') {
                                                            e.currentTarget.blur();
                                                        }
                                                    }}
                                                    style={{
                                                        width: '55px',
                                                        textAlign: 'center',
                                                        padding: '4px',
                                                        border: '1px solid #cbd5e1',
                                                        borderRadius: '4px'
                                                    }}
                                                />

                                                <button
                                                    type="button"
                                                    aria-label={`Aumentar cantidad de ${item.descripcion}`}
                                                    onClick={() => cambiarCantidad(
                                                        item.id_producto,
                                                        Number(item.cantidad) + 1
                                                    )}
                                                >
                                                    +
                                                </button>
                                            </div>
                                        </td>

                                        <td role="cell" className="pv-linea-importe" data-label="Importe" style={{
                                            padding: '10px',
                                            fontWeight: 'bold',
                                            color: '#28a745'
                                        }}>
                                            ${Number(item.subtotal).toFixed(2)}
                                        </td>

                                        <td role="cell" className="pv-linea-eliminar" style={{
                                            padding: '10px',
                                            textAlign: 'center'
                                        }}>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    eliminarDelCarrito(item.id_producto)
                                                }
                                                aria-label={`Eliminar ${item.descripcion} del ticket`}
                                                style={{
                                                    background: '#fee2e2',
                                                    color: '#dc2626',
                                                    border: 'none',
                                                    borderRadius: '5px',
                                                    padding: '7px 10px',
                                                    cursor: 'pointer',
                                                    fontSize: '16px'
                                                }}
                                            >
                                                🗑️
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {/* PANEL INFERIOR */}
                <div className="panel-inferior-ticket" style={{
                    background: '#f8fafc',
                    padding: '15px 20px',
                    borderTop: '1px solid #cbd5e1',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                }}>
                    <div>
                        <span style={{
                            fontSize: '14px',
                            color: '#64748b'
                        }}>
                            Total Artículos:{' '}
                            <strong>
                                {carrito.reduce(
                                    (acc, i) => acc + Number(i.cantidad),
                                    0
                                )}
                            </strong>
                        </span>
                    </div>

                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '20px'
                    }}>
                        <div style={{ textAlign: 'right' }}>
                            <span style={{
                                fontSize: '13px',
                                color: '#64748b',
                                display: 'block'
                            }}>
                                TOTAL A PAGAR
                            </span>

                            <span style={{
                                fontSize: '28px',
                                fontWeight: 'bold',
                                color: '#007bff'
                            }}>
                                ${totalPagar.toFixed(2)}
                            </span>
                        </div>

                        <button
                            type="button"
                            onClick={() => {
                                if (carrito.length > 0) {
                                    setMostrarModalCobro(true);
                                } else {
                                    mostrarNotificacion(
                                        'Agrega productos primero.',
                                        'advertencia'
                                    );
                                }
                            }}
                            style={{
                                background: '#28a745',
                                color: 'white',
                                border: 'none',
                                padding: '15px 30px',
                                fontSize: '18px',
                                fontWeight: 'bold',
                                borderRadius: '6px',
                                cursor: 'pointer'
                            }}
                        >
                            Cobrar
                        </button>
                    </div>
                </div>
            </div>

            {/* MODAL DE COBRO */}
            {mostrarModalCobro && (
                <div className="pv-modal-fondo" style={{
                    position: 'fixed',
                    inset: 0,
                    background: 'rgba(0,0,0,0.55)',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    zIndex: 1000,
                    padding: '15px'
                }}>
                    <div className="pv-modal-contenido" style={{
                        background: 'white',
                        width: '100%',
                        maxWidth: '420px',
                        maxHeight: '90vh',
                        overflowY: 'auto',
                        padding: '22px',
                        borderRadius: '12px',
                        boxShadow: '0 12px 35px rgba(0,0,0,0.25)',
                        boxSizing: 'border-box'
                    }}>
                        <h3 style={{
                            marginTop: 0,
                            color: '#1f3b58',
                            borderBottom: '2px solid #e2e8f0',
                            paddingBottom: '12px'
                        }}>
                            Cobrar Venta
                        </h3>

                        <div style={{
                            textAlign: 'center',
                            background: '#f8fafc',
                            padding: '12px',
                            margin: '15px 0',
                            borderRadius: '10px',
                            border: '1px solid #e2e8f0'
                        }}>
                            <span style={{
                                fontSize: '14px',
                                color: '#64748b'
                            }}>
                                Total a pagar
                            </span>

                            <div style={{
                                fontSize: '34px',
                                fontWeight: 'bold',
                                color: '#1d4ed8'
                            }}>
                                ${totalPagar.toLocaleString('es-CO')}
                            </div>
                        </div>

                        <label style={{
                            fontWeight: 'bold',
                            fontSize: '13px',
                            display: 'block',
                            marginBottom: '8px'
                        }}>
                            Método de Pago:
                        </label>

                        <div style={{
                            display: 'flex',
                            gap: '8px',
                            marginBottom: '18px'
                        }}>
                            {['Efectivo', 'Transferencia', 'Mixto'].map(metodo => (
                                <button
                                    key={metodo}
                                    type="button"
                                    onClick={() => setMetodoPago(metodo)}
                                    style={{
                                        flex: 1,
                                        padding: '10px 5px',
                                        border: metodoPago === metodo
                                            ? '2px solid #007bff'
                                            : '1px solid #cbd5e1',
                                        background: metodoPago === metodo
                                            ? '#ebf8ff'
                                            : 'white',
                                        borderRadius: '6px',
                                        fontWeight: 'bold',
                                        fontSize: '13px',
                                        cursor: 'pointer',
                                        color: metodoPago === metodo
                                            ? '#007bff'
                                            : '#334155'
                                    }}
                                >
                                    {metodo}
                                </button>
                            ))}
                        </div>

                        {/* EFECTIVO */}
                        {metodoPago === 'Efectivo' && (
                            <div style={{ marginBottom: '18px' }}>
                                <label style={{
                                    fontSize: '13px',
                                    fontWeight: 'bold',
                                    display: 'block',
                                    marginBottom: '5px'
                                }}>
                                    Monto Recibido:
                                </label>

                                <input
                                    type="number"
                                    step="0.01"
                                    value={montoRecibido}
                                    onChange={e =>
                                        setMontoRecibido(e.target.value)
                                    }
                                    placeholder="Dinero entregado"
                                    style={{
                                        width: '100%',
                                        padding: '10px',
                                        fontSize: '16px',
                                        boxSizing: 'border-box',
                                        border: '1px solid #cbd5e1',
                                        borderRadius: '6px'
                                    }}
                                />

                                <div style={{
                                    marginTop: '8px',
                                    fontSize: '14px'
                                }}>
                                    {montoRecibido === '' ? (
                                        <span style={{ color: '#64748b' }}>
                                            Ingresa el dinero entregado por el cliente.
                                        </span>
                                    ) : dineroIngresado < totalPagar ? (
                                        <span style={{
                                            color: '#dc3545',
                                            fontWeight: 'bold'
                                        }}>
                                            Dinero insuficiente. Faltan $
                                            {(totalPagar - dineroIngresado).toLocaleString('es-CO')}
                                        </span>
                                    ) : (
                                        <span style={{
                                            color: '#16a34a',
                                            fontWeight: 'bold'
                                        }}>
                                            Cambio a devolver: ${cambio.toLocaleString('es-CO')}
                                        </span>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* TRANSFERENCIA */}
                        {metodoPago === 'Transferencia' && (
                            <div style={{
                                padding: '14px',
                                background: '#f0f9ff',
                                borderRadius: '8px',
                                marginBottom: '18px',
                                color: '#075985',
                                fontSize: '13px'
                            }}>
                                El cliente debe transferir el total de $
                                <strong>
                                    {totalPagar.toLocaleString('es-CO')}
                                </strong>.
                            </div>
                        )}

                        {/* PAGO MIXTO */}
                        {metodoPago === 'Mixto' && (
                            <div style={{ marginBottom: '18px' }}>
                                <label style={{
                                    fontSize: '13px',
                                    fontWeight: 'bold',
                                    display: 'block',
                                    marginBottom: '5px'
                                }}>
                                    Monto en Efectivo:
                                </label>

                                <input
                                    type="text"
                                    value={montoEfectivoMixto}
                                    onChange={e => {
                                        const valor = e.target.value;
                                        setMontoEfectivoMixto(valor);

                                        const restante =
                                            totalPagar - parseMonto(valor);

                                        setMontoTransferenciaMixto(
                                            restante > 0
                                                ? restante.toFixed(2)
                                                : '0'
                                        );
                                    }}
                                    placeholder="Ej. 1000"
                                    style={{
                                        width: '100%',
                                        padding: '10px',
                                        fontSize: '16px',
                                        boxSizing: 'border-box',
                                        border: '1px solid #cbd5e1',
                                        borderRadius: '6px',
                                        marginBottom: '12px'
                                    }}
                                />

                                <label style={{
                                    fontSize: '13px',
                                    fontWeight: 'bold',
                                    display: 'block',
                                    marginBottom: '5px'
                                }}>
                                    Monto en Transferencia:
                                </label>

                                <input
                                    type="text"
                                    value={montoTransferenciaMixto}
                                    onChange={e => {
                                        const valor = e.target.value;

                                        setMontoTransferenciaMixto(valor);

                                        if (valor.trim() === '') {
                                            setMontoEfectivoMixto('');
                                            return;
                                        }

                                        const restante =
                                            totalPagar - parseMonto(valor);

                                        setMontoEfectivoMixto(
                                            restante > 0
                                                ? restante.toFixed(2)
                                                : '0'
                                        );
                                    }}
                                    placeholder="Ej. 1500"
                                    style={{
                                        width: '100%',
                                        padding: '10px',
                                        fontSize: '16px',
                                        boxSizing: 'border-box',
                                        border: '1px solid #cbd5e1',
                                        borderRadius: '6px'
                                    }}
                                />

                                <p style={{
                                    fontSize: '12px',
                                    color: '#64748b',
                                    marginBottom: 0
                                }}>
                                    La suma de ambos medios debe cubrir el total de la venta.
                                </p>
                            </div>
                        )}

                        {/* BOTONES DE REGISTRO */}
                        <div style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '8px',
                            marginTop: '12px'
                        }}>
                            <div style={{
                                display: 'flex',
                                gap: '10px'
                            }}>
                                <button
                                    type="button"
                                    onClick={() => confirmarCobro(true)}
                                    disabled={procesandoCobro}
                                    style={{
                                        flex: 1,
                                        background: '#2563eb',
                                        color: 'white',
                                        border: 'none',
                                        padding: '11px 8px',
                                        borderRadius: '7px',
                                        fontWeight: 'bold',
                                        fontSize: '13px',
                                        cursor: procesandoCobro
                                            ? 'not-allowed'
                                            : 'pointer',
                                        opacity: procesandoCobro ? 0.7 : 1
                                    }}
                                >
                                    🖨️ Imprimir ticket
                                </button>

                                <button
                                    type="button"
                                    onClick={() => confirmarCobro(false)}
                                    disabled={procesandoCobro}
                                    style={{
                                        flex: 1,
                                        background: '#16a34a',
                                        color: 'white',
                                        border: 'none',
                                        padding: '11px 8px',
                                        borderRadius: '7px',
                                        fontWeight: 'bold',
                                        fontSize: '13px',
                                        cursor: procesandoCobro
                                            ? 'not-allowed'
                                            : 'pointer',
                                        opacity: procesandoCobro ? 0.7 : 1
                                    }}
                                >
                                    ✓ Sin imprimir
                                </button>
                            </div>

                            <button
                                type="button"
                                disabled={procesandoCobro}
                                onClick={() => {
                                    setMostrarModalCobro(false);
                                    limpiarFormularioCobro();
                                }}
                                style={{
                                    background: '#f1f5f9',
                                    color: '#475569',
                                    border: '1px solid #cbd5e1',
                                    padding: '9px',
                                    borderRadius: '7px',
                                    fontWeight: '600',
                                    fontSize: '13px',
                                    cursor: procesandoCobro
                                        ? 'not-allowed'
                                        : 'pointer'
                                }}
                            >
                                Cancelar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL PARA MARCAR TICKET COMO PENDIENTE */}
            {mostrarModalPendiente && (
                <div
                    className="pv-modal-fondo"
                    onClick={() => setMostrarModalPendiente(false)}
                    style={{
                        position: 'fixed',
                        inset: 0,
                        background: 'rgba(0,0,0,0.60)',
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        zIndex: 1100,
                        padding: '15px'
                    }}
                >
                    <div
                        className="pv-modal-contenido"
                        onClick={e => e.stopPropagation()}
                        style={{
                            background: 'white',
                            width: '100%',
                            maxWidth: '400px',
                            padding: '25px',
                            borderRadius: '12px',
                            boxShadow: '0 12px 35px rgba(0,0,0,0.25)',
                            boxSizing: 'border-box'
                        }}
                    >
                        <h3 style={{
                            marginTop: 0,
                            marginBottom: '8px',
                            color: '#1f3b58'
                        }}>
                            ⏳ pendiente
                        </h3>

                        <p style={{
                            fontSize: '13px',
                            color: '#64748b',
                            marginBottom: '20px'
                        }}>
                            Escribe el nombre del cliente. Este nombre aparecerá
                            en lugar del número del ticket.
                        </p>

                        <label style={{
                            display: 'block',
                            fontSize: '13px',
                            fontWeight: 'bold',
                            color: '#334155',
                            marginBottom: '7px'
                        }}>
                            Nombre del cliente
                        </label>

                        <input
                            type="text"
                            autoFocus
                            maxLength={60}
                            value={nombrePendiente}
                            onChange={e => setNombrePendiente(e.target.value)}
                            onKeyDown={e => {
                                if (e.key === 'Enter') {
                                    guardarTicketPendiente();
                                }
                            }}
                            placeholder="Ej. Juan, María, Don Pedro..."
                            style={{
                                width: '100%',
                                padding: '12px',
                                border: '1px solid #cbd5e1',
                                borderRadius: '7px',
                                fontSize: '15px',
                                boxSizing: 'border-box',
                                outline: 'none',
                                marginBottom: '20px'
                            }}
                        />

                        <div style={{
                            display: 'flex',
                            gap: '10px'
                        }}>
                            <button
                                type="button"
                                onClick={() => {
                                    setMostrarModalPendiente(false);
                                    setNombrePendiente('');
                                }}
                                style={{
                                    flex: 1,
                                    padding: '11px',
                                    background: '#f1f5f9',
                                    color: '#475569',
                                    border: '1px solid #cbd5e1',
                                    borderRadius: '7px',
                                    fontWeight: 'bold',
                                    cursor: 'pointer'
                                }}
                            >
                                Cancelar
                            </button>

                            <button
                                type="button"
                                onClick={guardarTicketPendiente}
                                style={{
                                    flex: 1,
                                    padding: '11px',
                                    background: '#d97706',
                                    color: 'white',
                                    border: 'none',
                                    borderRadius: '7px',
                                    fontWeight: 'bold',
                                    cursor: 'pointer'
                                }}
                            >
                                Guardar pendiente
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
