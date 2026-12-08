
import API_URL, { apiFetch } from '../config/api';
import Paginacion from '../components/Paginacion';
import { useState, useEffect, useCallback } from 'react';

const obtenerFechaHoy = () => {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());

  const obtener = (tipo) => partes.find(p => p.type === tipo)?.value;
  return `${obtener('year')}-${obtener('month')}-${obtener('day')}`;
};

const formatoDinero = (valor) =>
  `$${Number(valor || 0).toLocaleString('es-CO')}`;

const parsearFechaVenta = (valorFecha) => {
  if (!valorFecha) return null;
  if (valorFecha instanceof Date) {
    return Number.isNaN(valorFecha.getTime()) ? null : valorFecha;
  }

  const texto = String(valorFecha).trim();
  if (!texto) return null;

  const normalizado = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(texto)
    ? `${texto.replace(' ', 'T')}-05:00`
    : texto;

  const fecha = new Date(normalizado);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
};

const formatearFechaColombia = (valorFecha) => {
  const fecha = parsearFechaVenta(valorFecha);
  if (!fecha) return '—';

  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(fecha);
};

const formatearHoraColombia = (valorFecha) => {
  const fecha = parsearFechaVenta(valorFecha);
  if (!fecha) return '—';

  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  }).format(fecha);
};

const formatearFechaHoraColombia = (valorFecha) => {
  const fecha = parsearFechaVenta(valorFecha);
  if (!fecha) return '—';

  return `${formatearFechaColombia(fecha)} ${formatearHoraColombia(fecha)}`;
};

const esVentaAnulada = (estado) =>
  estado === 'Anulada' || estado === 'CANCELADA';

const escaparHtml = (valor) =>
  String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const estilos = {
  contenedor: {
    display: 'flex',
    minHeight: 'calc(100vh - 50px)',
    background: '#f1f5f9',
    fontFamily: 'Segoe UI, sans-serif',
    color: '#1e293b',
    flexWrap: 'wrap'
  },
  panelIzquierdo: {
    width: '430px',
    maxWidth: '100%',
    background: '#fff',
    borderRight: '1px solid #e2e8f0',
    display: 'flex',
    flexDirection: 'column',
    padding: '22px',
    boxSizing: 'border-box'
  },
  titulo: {
    margin: '0 0 5px',
    color: '#1e3a5f',
    fontSize: '21px',
    fontWeight: '700'
  },
  subtitulo: {
    color: '#64748b',
    fontSize: '13px',
    marginBottom: '18px'
  },
  etiqueta: {
    display: 'block',
    fontSize: '12px',
    fontWeight: '600',
    color: '#475569',
    marginBottom: '7px'
  },
  campo: {
    width: '100%',
    boxSizing: 'border-box',
    padding: '11px 12px',
    border: '1px solid #cbd5e1',
    borderRadius: '8px',
    fontSize: '14px',
    outline: 'none',
    background: '#fff'
  },
  tablaContenedor: {
    flex: 1,
    overflow: 'auto',
    border: '1px solid #e2e8f0',
    borderRadius: '10px',
    marginTop: '17px',
    minHeight: '220px'
  },
  tabla: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '12px',
    textAlign: 'left'
  },
  encabezadoTabla: {
    background: '#f8fafc',
    color: '#475569',
    position: 'sticky',
    top: 0,
    zIndex: 1
  },
  panelDerecho: {
    flex: 1,
    minWidth: '300px',
    padding: '25px',
    display: 'flex',
    flexDirection: 'column',
    overflowY: 'auto',
    boxSizing: 'border-box'
  },
  tarjeta: {
    background: '#fff',
    padding: '25px',
    borderRadius: '14px',
    boxShadow: '0 3px 12px rgba(15, 23, 42, 0.06)',
    display: 'flex',
    flexDirection: 'column',
    minHeight: '500px'
  },
  boton: {
    border: 'none',
    borderRadius: '8px',
    padding: '11px 16px',
    fontSize: '13px',
    fontWeight: '600',
    cursor: 'pointer'
  }
};

export default function HistorialVentas() {
  const obtenerSesion = () => {
    try {
      return JSON.parse(localStorage.getItem('sesion_pos') || 'null');
    } catch {
      return null;
    }
  };

  const sesion = obtenerSesion();
  const token = sesion?.token || '';

  const esAdmin =
    Number(sesion?.usuario?.id_rol) === 1 ||
    sesion?.usuario?.rol === 'ADMIN';
  const [ventas, setVentas] = useState([]);
  const [pagina, setPagina] = useState(1);
  const [paginacion, setPaginacion] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [ventaSeleccionada, setVentaSeleccionada] = useState(null);
  const [{ inicio, fin }, setRango] = useState({ inicio: '', fin: '' });
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [filtroFechaActivo, setFiltroFechaActivo] = useState('todas');
  const [metodoFiltro, setMetodoFiltro] = useState('Todos');
  const [cargando, setCargando] = useState(false);
  const [mostrarConfirmacion, setMostrarConfirmacion] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [notificacion, setNotificacion] = useState(null);

  const mostrarMensaje = useCallback((mensaje, tipo = 'exito') => {
    setNotificacion({ mensaje, tipo });

    window.setTimeout(() => {
      setNotificacion(null);
    }, 3500);
  }, []);

  const cargarVentas = useCallback(async (idMantener = null, signal) => {
    setCargando(true);

    try {
      const params = new URLSearchParams({ pagina: String(pagina), q: busqueda.trim() });
      if (inicio) params.set('fechaInicio', inicio);
      if (fin) params.set('fechaFin', fin);
      if (metodoFiltro !== 'Todos') params.set('metodo', metodoFiltro);
      const res = await apiFetch(`${API_URL}/api/ventas?${params}`, {
        headers: { Authorization: `Bearer ${token}` }, signal
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(
          data.message || data.error?.message || 'No fue posible cargar las ventas.'
        );
      }

      if (signal?.aborted) return;
      const lista = Array.isArray(data.ventas) ? data.ventas : [];
      setVentas(lista);
      setPaginacion(data.paginacion);

      setVentaSeleccionada((anterior) => {
        const idSeleccionado = idMantener ?? anterior?.idVenta;
        const ventaEncontrada = lista.find(
          v => String(v.idVenta) === String(idSeleccionado)
        );
        return ventaEncontrada || lista[0] || null;
      });
    } catch (error) {
      if (signal?.aborted) return;
      setVentas([]);
      setPaginacion(null);
      setVentaSeleccionada(null);
      console.error('Error al cargar historial:', error);
      mostrarMensaje(error.message || 'Error de conexión al cargar las ventas.', 'error');
    } finally {
      if (!signal?.aborted) setCargando(false);
    }
  }, [busqueda, inicio, fin, metodoFiltro, mostrarMensaje, pagina, token]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => cargarVentas(null, controller.signal), 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [cargarVentas]);

  const cancelarVentaActual = async () => {
    if (!ventaSeleccionada || cancelando) return;

    if (esVentaAnulada(ventaSeleccionada.estado)) {
      setMostrarConfirmacion(false);
      mostrarMensaje('Esta venta ya se encuentra anulada.', 'error');
      return;
    }

    setCancelando(true);

    try {
      const res = await apiFetch(
        `${API_URL}/api/ventas/${ventaSeleccionada.idVenta}`,
        {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(
          data.message || data.error?.message || 'No se pudo anular la venta.'
        );
      }

      const idCancelado = ventaSeleccionada.idVenta;

      setMostrarConfirmacion(false);
      mostrarMensaje('Venta anulada correctamente. El inventario fue reintegrado.');

      await cargarVentas(idCancelado);
    } catch (error) {
      console.error('Error al anular venta:', error);
      setMostrarConfirmacion(false);
      mostrarMensaje(error.message || 'Error de conexión al anular la venta.', 'error');
    } finally {
      setCancelando(false);
    }
  };

  const reimprimirTicket = () => {
    if (!ventaSeleccionada) return;

    const ventana = window.open('', '_blank', 'width=420,height=680');
    if (!ventana) {
      mostrarMensaje('El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes.', 'error');
      return;
    }

    const fechaOriginal = formatearFechaColombia(ventaSeleccionada.fecha);
    const horaOriginal = formatearHoraColombia(ventaSeleccionada.fecha);
    const cajero = ventaSeleccionada.cajero || ventaSeleccionada.nombre_cajero || 'Ex-empleado (Despedido)';
    const estadoTexto = esVentaAnulada(ventaSeleccionada.estado) ? 'ANULADA' : 'COMPLETADA';

    const filasProductos = Array.isArray(ventaSeleccionada.items) && ventaSeleccionada.items.length > 0
      ? ventaSeleccionada.items.map((item) => `
          <tr>
            <td>${escaparHtml(item.cantidad)}</td>
            <td>${escaparHtml(item.descripcion)}</td>
            <td style="text-align:right;">${escaparHtml(formatoDinero(item.importe))}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="3" style="text-align:center;">Sin detalles</td></tr>';

    const detallePagoHtml = ventaSeleccionada.metodo === 'Mixto'
      ? `
        <div>Efectivo: <strong>${escaparHtml(formatoDinero(ventaSeleccionada.monto_efectivo ?? ventaSeleccionada.montoEfectivo))}</strong></div>
        <div>Transferencia: <strong>${escaparHtml(formatoDinero(ventaSeleccionada.monto_transferencia ?? ventaSeleccionada.montoTransferencia))}</strong></div>
      `
      : `
        <div>Pago con: <strong>${escaparHtml(formatoDinero(ventaSeleccionada.pagoCon ?? ventaSeleccionada.total))}</strong></div>
        <div>Cambio: <strong>${escaparHtml(formatoDinero(ventaSeleccionada.cambio ?? 0))}</strong></div>
      `;

    ventana.document.write(`
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8" />
        <title>Ticket #${escaparHtml(ventaSeleccionada.idVenta)}</title>
        <style>
          body { font-family: 'Courier New', monospace; width: min(calc(100% - 16px), 300px); margin: 16px auto; color: #0f172a; font-size: 12px; }
          h2 { margin: 0 0 4px; text-align: center; font-size: 16px; }
          .sub { text-align: center; color: #475569; margin-bottom: 10px; font-size: 11px; }
          .sep { border-top: 1px dashed #94a3b8; margin: 10px 0; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th, td { padding: 4px 2px; vertical-align: top; text-align: left; }
          th { border-bottom: 1px solid #cbd5e1; }
          .totales { text-align: right; margin-top: 8px; line-height: 1.6; }
          .total-final { font-size: 15px; font-weight: bold; margin-top: 6px; }
          .pie { text-align: center; margin-top: 14px; font-size: 11px; color: #475569; }
        </style>
      </head>
      <body>
        <h2>${escaparHtml(sesion?.negocio?.nombre || 'Recibo de venta')}</h2>
        <div class="sub">Copia de Ticket #${escaparHtml(ventaSeleccionada.idVenta)}</div>
        <div><strong>Factura:</strong> ${escaparHtml(ventaSeleccionada.numero_factura || '—')}</div>
        <div><strong>Fecha:</strong> ${escaparHtml(fechaOriginal)}</div>
        <div><strong>Hora:</strong> ${escaparHtml(horaOriginal)}</div>
        <div><strong>Cajero:</strong> ${escaparHtml(cajero)}</div>
        <div><strong>Método:</strong> ${escaparHtml(ventaSeleccionada.metodo || '—')}</div>
        <div><strong>Estado:</strong> ${escaparHtml(estadoTexto)}</div>
        <div class="sep"></div>
        <table>
          <thead>
            <tr>
              <th>Cant</th>
              <th>Descripción</th>
              <th style="text-align:right;">Importe</th>
            </tr>
          </thead>
          <tbody>
            ${filasProductos}
          </tbody>
        </table>
        <div class="sep"></div>
        <div class="totales">
          ${detallePagoHtml}
          <div class="total-final">TOTAL: ${escaparHtml(formatoDinero(ventaSeleccionada.total))}</div>
        </div>
        <div class="pie">Fecha original conservada (Hora Colombia)</div>
      </body>
      </html>
    `);
    ventana.document.close();
    ventana.focus();
    ventana.print();
  };

  const esAnulada = esVentaAnulada(ventaSeleccionada?.estado);
  const rangoInvalido = Boolean(fechaInicio && fechaFin && fechaInicio > fechaFin);
  const hoy = obtenerFechaHoy();
  const aplicarRango = (desde, hasta, preset = 'rango') => {
    setFechaInicio(desde);
    setFechaFin(hasta);
    setRango({ inicio: desde, fin: hasta });
    setFiltroFechaActivo(desde || hasta ? preset : 'todas');
    setPagina(1);
  };
  const formatoFecha = fecha => formatearFechaColombia(`${fecha} 00:00:00`);
  let rangoConsultado = 'Todas las fechas';
  if (inicio && fin) rangoConsultado = inicio === fin ? formatoFecha(inicio) : `${formatoFecha(inicio)} al ${formatoFecha(fin)}`;
  else if (inicio) rangoConsultado = `Desde el ${formatoFecha(inicio)}`;
  else if (fin) rangoConsultado = `Hasta el ${formatoFecha(fin)}`;

  return (
    <div className="historial-venta" style={estilos.contenedor}>

      {/* PANEL IZQUIERDO */}
      <section className="historial-lista" style={estilos.panelIzquierdo}>
        <div style={{ marginBottom: '20px' }}>
          <h2 style={estilos.titulo}>Historial de ventas</h2>
          <div style={estilos.subtitulo}>
            Consulta y administra los tickets registrados.
          </div>
        </div>

        <form style={{ marginBottom: '15px' }} onSubmit={event => {
          event.preventDefault();
          if (!rangoInvalido) aplicarRango(fechaInicio, fechaFin);
        }}>
          <div className="historial-rango">
          <label htmlFor="historial-fecha-inicio" style={estilos.etiqueta}>
              Desde
              <input id="historial-fecha-inicio" type="date" value={fechaInicio} onChange={event => setFechaInicio(event.target.value)}
                aria-invalid={rangoInvalido} aria-describedby={rangoInvalido ? 'historial-rango-error' : undefined}
                style={estilos.campo} />
            </label>
          <label htmlFor="historial-fecha-fin" style={estilos.etiqueta}>
              Hasta
              <input id="historial-fecha-fin" type="date" value={fechaFin} onChange={event => setFechaFin(event.target.value)}
                aria-invalid={rangoInvalido} aria-describedby={rangoInvalido ? 'historial-rango-error' : undefined}
                style={estilos.campo} />
            </label>
          </div>
          {rangoInvalido && <p id="historial-rango-error" role="alert" style={{ color: '#b91c1c', fontSize: '13px' }}>
            La fecha «Hasta» debe ser igual o posterior a «Desde».
          </p>}
          <div className="historial-rango-acciones">
            <button type="submit" disabled={rangoInvalido}
              aria-pressed={filtroFechaActivo === 'rango'}
              style={{ ...estilos.boton,
                background: filtroFechaActivo === 'rango' ? '#1e3a5f' : '#e2e8f0',
                color: filtroFechaActivo === 'rango' ? '#fff' : '#334155' }}>
              Aplicar fechas
            </button>
            <button
              type="button"
              onClick={() => aplicarRango(hoy, hoy, 'hoy')}
              aria-pressed={filtroFechaActivo === 'hoy'}
              style={{
                ...estilos.boton,
                background: filtroFechaActivo === 'hoy' ? '#1e3a5f' : '#e2e8f0',
                color: filtroFechaActivo === 'hoy' ? '#fff' : '#334155'
              }}
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => aplicarRango('', '', 'todas')}
              aria-pressed={filtroFechaActivo === 'todas'}
              style={{
                ...estilos.boton,
                background: filtroFechaActivo === 'todas' ? '#1e3a5f' : '#e2e8f0',
                color: filtroFechaActivo === 'todas' ? '#fff' : '#334155'
              }}
            >
              Todas las fechas
            </button>
          </div>
        </form>

        <div style={{ marginBottom: '15px' }}>
          <label style={estilos.etiqueta}>Método de pago</label>
          <select
            value={metodoFiltro}
            onChange={e => { setMetodoFiltro(e.target.value); setPagina(1); }}
            style={estilos.campo}
          >
            <option value="Todos">Todos los métodos</option>
            <option value="Efectivo">Efectivo</option>
            <option value="Transferencia">Transferencia</option>
            <option value="Mixto">Mixto (Efectivo + Transferencia)</option>
          </select>
        </div>

        <div>
          <label style={estilos.etiqueta}>Buscar ticket, factura o cajero</label>
          <input
            type="text"
            placeholder="Escribe un folio, factura o nombre..."
            value={busqueda}
            maxLength={150}
            onChange={e => { setBusqueda(e.target.value); setPagina(1); }}
            style={estilos.campo}
          />
        </div>

        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: '20px',
          marginBottom: '9px'
        }}>
          <strong style={{ fontSize: '13px', color: '#334155' }}>
            {rangoConsultado}
          </strong>
        </div>

        <Paginacion datos={paginacion} etiqueta="ventas" cargando={cargando} onPagina={setPagina} />
        <div style={estilos.tablaContenedor}>
          <table style={estilos.tabla}>
            <thead style={estilos.encabezadoTabla}>
              <tr>
                <th style={{ padding: '12px 7px' }}>Folio</th>
                <th style={{ padding: '12px 7px' }}>Arts.</th>
                <th style={{ padding: '12px 7px' }}>Fecha</th>
                <th style={{ padding: '12px 7px' }}>Total</th>
              </tr>
            </thead>

            <tbody>
              {cargando ? (
                <tr>
                  <td colSpan="4" style={{ padding: '25px', textAlign: 'center', color: '#64748b' }}>
                    Cargando ventas...
                  </td>
                </tr>
              ) : ventas.length === 0 ? (
                <tr>
                  <td colSpan="4" style={{ padding: '25px', textAlign: 'center', color: '#94a3b8' }}>
                    No hay tickets para esta búsqueda.
                  </td>
                </tr>
              ) : (
                ventas.map(v => {
                  const seleccionado =
                    String(ventaSeleccionada?.idVenta) === String(v.idVenta);

                  const totalArts = Array.isArray(v.items)
                    ? v.items.reduce((acc, item) => acc + Number(item.cantidad || 0), 0)
                    : 0;

                  const anulada = esVentaAnulada(v.estado);

                  return (
                    <tr
                      key={v.idVenta}
                      onClick={() => setVentaSeleccionada(v)}
                      style={{
                        background: seleccionado
                          ? '#eaf2ff'
                          : anulada ? '#fff1f2' : '#fff',
                        borderBottom: '1px solid #f1f5f9',
                        cursor: 'pointer'
                      }}
                    >
                      <td style={{ padding: '12px 7px', fontWeight: '700' }}>
                        #{v.idVenta}
                      </td>
                      <td style={{ padding: '12px 7px' }}>
                        {totalArts}
                      </td>
                      <td style={{ padding: '12px 7px', fontSize: '11px', color: '#64748b' }}>
                        <div>{formatearFechaColombia(v.fecha)}</div>
                        <div>{formatearHoraColombia(v.fecha)}</div>
                      </td>
                      <td style={{
                        padding: '12px 7px',
                        fontWeight: '700',
                        color: anulada ? '#dc2626' : '#15803d'
                      }}>
                        {formatoDinero(v.total)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Paginacion datos={paginacion} etiqueta="ventas" cargando={cargando} onPagina={setPagina} />

        <div style={{
          marginTop: '15px',
          padding: '13px',
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '9px',
          fontSize: '12px',
          color: '#64748b'
        }}>
          Los tickets anulados se muestran en color rojo.
        </div>
      </section>

      {/* PANEL DERECHO: DETALLE DEL TICKET */}
      <section className="historial-detalle" style={{
        ...estilos.panelDerecho,
        position: 'sticky',
        top: '16px',
        alignSelf: 'flex-start',
        maxHeight: 'calc(100dvh - 32px)'
      }}>
        {ventaSeleccionada ? (
          <div style={estilos.tarjeta}>

            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              borderBottom: '1px solid #e2e8f0',
              paddingBottom: '18px',
              marginBottom: '20px'
            }}>
              <div>
                <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '4px' }}>
                  DETALLE DE LA VENTA
                </div>
                <h2 style={{ margin: 0, color: '#1e3a5f', fontSize: '25px' }}>
                  Ticket #{ventaSeleccionada.idVenta}
                </h2>
                {ventaSeleccionada.numero_factura && (
                  <div style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>
                    Factura: <strong>{ventaSeleccionada.numero_factura}</strong>
                  </div>
                )}
              </div>

              <span style={{
                background: esAnulada ? '#fee2e2' : '#dcfce7',
                color: esAnulada ? '#b91c1c' : '#15803d',
                padding: '7px 12px',
                borderRadius: '20px',
                fontSize: '12px',
                fontWeight: '700'
              }}>
                {esAnulada ? 'VENTA ANULADA' : 'VENTA COMPLETADA'}
              </span>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: '14px',
              marginBottom: '22px',
              fontSize: '13px'
            }}>
              <div>
                <div style={{ color: '#64748b', marginBottom: '4px' }}>Cajero</div>
                <strong>
                  {ventaSeleccionada.cajero ||
                    ventaSeleccionada.nombre_cajero ||
                    'Ex-empleado (Despedido)'}
                </strong>
              </div>

              <div>
                <div style={{ color: '#64748b', marginBottom: '4px' }}>Cliente</div>
                <strong>Público en general</strong>
              </div>

              <div>
                <div style={{ color: '#64748b', marginBottom: '4px' }}>Fecha y hora de venta</div>
                <strong>{formatearFechaHoraColombia(ventaSeleccionada.fecha)}</strong>
              </div>

              <div>
                <div style={{ color: '#64748b', marginBottom: '4px' }}>Método de pago</div>
                <strong>{ventaSeleccionada.metodo || '—'}</strong>
              </div>
            </div>

            <div style={{
              border: '1px solid #e2e8f0',
              borderRadius: '10px',
              overflowX: 'auto',
              marginBottom: '22px'
            }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead style={{ background: '#f8fafc', color: '#475569' }}>
                  <tr>
                    <th style={{ padding: '13px', textAlign: 'left' }}>Cant.</th>
                    <th style={{ padding: '13px', textAlign: 'left' }}>Descripción</th>
                    <th style={{ padding: '13px', textAlign: 'right' }}>Importe</th>
                  </tr>
                </thead>

                <tbody>
                  {Array.isArray(ventaSeleccionada.items) &&
                    ventaSeleccionada.items.length > 0 ? (
                    ventaSeleccionada.items.map((item, idx) => (
                      <tr key={idx} style={{ borderTop: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '13px', fontWeight: '600' }}>
                          {item.cantidad}
                        </td>
                        <td style={{ padding: '13px' }}>
                          {item.descripcion}
                        </td>
                        <td style={{
                          padding: '13px',
                          textAlign: 'right',
                          fontWeight: '600'
                        }}>
                          {formatoDinero(item.importe)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="3" style={{
                        padding: '25px',
                        textAlign: 'center',
                        color: '#94a3b8'
                      }}>
                        No hay detalles para este ticket.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              flexWrap: 'wrap',
              gap: '20px',
              borderTop: '1px solid #e2e8f0',
              paddingTop: '20px',
              marginTop: 'auto'
            }}>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={reimprimirTicket}
                  style={{
                    ...estilos.boton,
                    background: '#eff6ff',
                    color: '#1d4ed8'
                  }}
                >
                  Reimprimir ticket
                </button>
                {esAdmin && !esAnulada && (
                  <button
                    onClick={() => setMostrarConfirmacion(true)}
                    style={{
                      ...estilos.boton,
                      background: '#fee2e2',
                      color: '#b91c1c'
                    }}
                  >
                    Anular venta y reintegrar stock
                  </button>
                )}
              </div>

              <div style={{
                textAlign: 'right',
                fontSize: '13px',
                color: '#475569',
                minWidth: '200px'
              }}>
                {ventaSeleccionada.metodo === 'Mixto' ? (
                  <>
                    <div style={{ marginBottom: '7px' }}>
                      Pago en efectivo:{' '}
                      <strong>
                        {formatoDinero(
                          ventaSeleccionada.monto_efectivo ??
                          ventaSeleccionada.montoEfectivo
                        )}
                      </strong>
                    </div>
                    <div style={{ marginBottom: '7px' }}>
                      Pago por transferencia:{' '}
                      <strong>
                        {formatoDinero(
                          ventaSeleccionada.monto_transferencia ??
                          ventaSeleccionada.montoTransferencia
                        )}
                      </strong>
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ marginBottom: '7px' }}>
                      Pago con: <strong>{formatoDinero(ventaSeleccionada.pagoCon)}</strong>
                    </div>
                    <div style={{ marginBottom: '7px' }}>
                      Cambio devuelto: <strong>{formatoDinero(ventaSeleccionada.cambio)}</strong>
                    </div>
                  </>
                )}

                <div style={{
                  borderTop: '1px solid #e2e8f0',
                  paddingTop: '12px',
                  marginTop: '10px',
                  fontSize: '22px',
                  fontWeight: '800',
                  color: esAnulada ? '#dc2626' : '#15803d'
                }}>
                  Total: {formatoDinero(ventaSeleccionada.total)}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div style={{
            background: '#fff',
            borderRadius: '14px',
            padding: '24px 20px',
            textAlign: 'center',
            color: '#94a3b8',
            boxShadow: '0 3px 12px rgba(15, 23, 42, 0.04)'
          }}>
            <div style={{ fontSize: '28px', marginBottom: '8px' }}>▤</div>
            <strong style={{ color: '#475569' }}>No hay un ticket seleccionado</strong>
            <p style={{ fontSize: '13px', margin: '6px 0 0' }}>
              Selecciona una venta de la lista para consultar su detalle.
            </p>
          </div>
        )}
      </section>

      {/* NOTIFICACIÓN DENTRO DE LA PÁGINA */}
      {notificacion && (
        <div style={{
          position: 'fixed',
          top: '20px',
          right: '20px',
          zIndex: 10000,
          maxWidth: '360px',
          padding: '15px 19px',
          borderRadius: '10px',
          background: notificacion.tipo === 'error' ? '#fff1f2' : '#f0fdf4',
          color: notificacion.tipo === 'error' ? '#be123c' : '#166534',
          border: `1px solid ${notificacion.tipo === 'error' ? '#fecdd3' : '#bbf7d0'}`,
          boxShadow: '0 8px 25px rgba(15,23,42,0.12)',
          fontSize: '13px',
          fontWeight: '600'
        }}>
          {notificacion.tipo === 'error' ? '⚠ ' : '✓ '}
          {notificacion.mensaje}
        </div>
      )}

      {/* MODAL DE CONFIRMACIÓN */}
      {mostrarConfirmacion && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.55)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
          zIndex: 9999
        }}>
          <div style={{
            background: '#fff',
            width: '100%',
            maxWidth: '420px',
            borderRadius: '14px',
            padding: '25px',
            boxShadow: '0 15px 45px rgba(0,0,0,0.2)'
          }}>
            <h3 style={{ marginTop: 0, color: '#1e293b' }}>
              ¿Anular esta venta?
            </h3>

            <p style={{
              color: '#64748b',
              fontSize: '14px',
              lineHeight: '1.6'
            }}>
              Vas a anular el ticket #{ventaSeleccionada?.idVenta}.
              Los productos de esta venta volverán al inventario.
              Esta acción no debe repetirse.
            </p>

            <div style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '10px',
              marginTop: '25px'
            }}>
              <button
                disabled={cancelando}
                onClick={() => setMostrarConfirmacion(false)}
                style={{
                  ...estilos.boton,
                  background: '#f1f5f9',
                  color: '#475569'
                }}
              >
                Volver
              </button>

              <button
                disabled={cancelando}
                onClick={cancelarVentaActual}
                style={{
                  ...estilos.boton,
                  background: '#dc2626',
                  color: '#fff',
                  opacity: cancelando ? 0.7 : 1
                }}
              >
                {cancelando ? 'Anulando...' : 'Sí, anular venta'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
