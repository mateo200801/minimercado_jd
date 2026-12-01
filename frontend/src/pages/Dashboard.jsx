
import { useCallback, useEffect, useRef, useState } from 'react';
import API_URL, { apiFetch } from '../config/api';

export default function Dashboard() {
    const [datos, setDatos] = useState(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState('');

    const hoy = new Date().toLocaleDateString('en-CA', {
        timeZone: 'America/Bogota'
    });

    const [fechaInicio, setFechaInicio] = useState(hoy);
    const [fechaFin, setFechaFin] = useState(hoy);

    const solicitud = useRef(null);
    const cargarDashboard = useCallback(async (inicio, fin) => {
        solicitud.current?.abort();
        const controller = new AbortController();
        solicitud.current = controller;
        try {
            setCargando(true);
            setError('');

            const sesion = JSON.parse(localStorage.getItem('sesion_pos'));

            if (!sesion || !sesion.token) {
                throw new Error('No se encontró una sesión válida');
            }

            const respuesta = await apiFetch(
                `${API_URL}/api/dashboard?fechaInicio=${inicio}&fechaFin=${fin}`,
                {
                    signal: controller.signal,
                    headers: {
                        Authorization: `Bearer ${sesion.token}`
                    }
                }
            );

            const resultado = await respuesta.json();

            if (!respuesta.ok || !resultado.success) {
                throw new Error(
                    resultado.message ||
                    resultado.error?.message ||
                    'Error al cargar el Dashboard'
                );
            }

            if (!controller.signal.aborted) setDatos(resultado);
        } catch (err) {
            if (!controller.signal.aborted) setError(err.message);
        } finally {
            if (!controller.signal.aborted) setCargando(false);
        }
    }, []);

    useEffect(() => {
        const inicio = window.setTimeout(() => cargarDashboard(hoy, hoy));
        return () => {
            window.clearTimeout(inicio);
            solicitud.current?.abort();
        };
    }, [cargarDashboard, hoy]);

    const actualizar = () => cargarDashboard(fechaInicio, fechaFin);

    const formatoDinero = (valor) =>
        Number(valor || 0).toLocaleString('es-CO', {
            style: 'currency',
            currency: 'COP',
            maximumFractionDigits: 0
        });

    if (cargando) {
        return (
            <div className="dashboard-compacto estado-dashboard">
                Cargando Dashboard...
            </div>
        );
    }

    if (error) {
        return (
            <div className="dashboard-compacto estado-dashboard">
                <h2>Dashboard</h2>
                <p style={{ color: '#dc3545' }}>{error}</p>
                <button className="boton-actualizar" onClick={actualizar}>
                    Intentar nuevamente
                </button>
            </div>
        );
    }

    if (!datos) return null;

    const resumen = datos.resumen || {};
    const ventasPorDia = datos.ventasPorDia || [];
    const productosMasVendidos = datos.productosMasVendidos || [];
    const ventasPorEmpleado = datos.ventasPorEmpleado || [];
    const productosBajoStock = datos.productosBajoStock || [];
    const ultimasVentas = datos.ultimasVentas || [];

    const maxVenta = Math.max(
        ...ventasPorDia.map(v => Number(v.total)),
        1
    );

    const totalVentas = Number(resumen.ventasTotales || 0);

    const tarjetas = [
        {
            titulo: 'Ventas totales',
            valor: formatoDinero(resumen.ventasTotales),
            icono: '💰',
            color: '#2563eb'
        },
        {
            titulo: 'Cantidad de ventas',
            valor: resumen.cantidadVentas || 0,
            icono: '🧾',
            color: '#0891b2'
        },
        {
            titulo: 'Ganancia estimada',
            valor: formatoDinero(resumen.gananciaTotal),
            icono: '📈',
            color: '#16a34a'
        },
        {
            titulo: 'Stock bajo',
            valor: resumen.productosBajoStock || 0,
            icono: '📦',
            color: '#ea580c'
        }
    ];

    return (
        <div className="dashboard-compacto">

            <style>{`
                .dashboard-compacto {
                    padding: 12px 18px;
                    max-width: 1700px;
                    margin: 0 auto;
                    color: #334155;
                    box-sizing: border-box;
                    font-size: 13px;
                }

                .dashboard-compacto * {
                    box-sizing: border-box;
                }

                .encabezado-dashboard {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    margin-bottom: 10px;
                }

                .encabezado-dashboard h1 {
                    color: #1f3b58;
                    font-size: 22px;
                    margin: 0;
                }

                .encabezado-dashboard p {
                    color: #64748b;
                    margin: 3px 0 0;
                    font-size: 12px;
                }

                .filtros-dashboard {
                    display: flex;
                    align-items: end;
                    gap: 10px;
                    flex-wrap: wrap;
                    background: white;
                    padding: 9px 12px;
                    border: 1px solid #e5eaf0;
                    border-radius: 10px;
                    margin-bottom: 10px;
                    box-shadow: 0 2px 7px rgba(0,0,0,0.04);
                }

                .campo-fecha label {
                    display: block;
                    font-weight: 600;
                    font-size: 11px;
                    margin-bottom: 3px;
                    color: #475569;
                }

                .campo-fecha input {
                    padding: 6px 8px;
                    border: 1px solid #cbd5e1;
                    border-radius: 6px;
                    font-size: 12px;
                    color: #334155;
                }

                .boton-actualizar {
                    background: #1f3b58;
                    color: white;
                    border: none;
                    border-radius: 7px;
                    padding: 8px 13px;
                    cursor: pointer;
                    font-weight: 600;
                    font-size: 12px;
                }

                .boton-filtro {
                    background: #2563eb;
                }

                .tarjetas-dashboard {
                    display: grid;
                    grid-template-columns: repeat(4, minmax(0, 1fr));
                    gap: 10px;
                    margin-bottom: 10px;
                }

                .tarjeta-dashboard {
                    background: white;
                    border: 1px solid #e5eaf0;
                    border-radius: 10px;
                    padding: 11px 13px;
                    box-shadow: 0 2px 7px rgba(0,0,0,0.04);
                    min-width: 0;
                }

                .tarjeta-kpi {
                    border-left: 4px solid;
                }

                .kpi-titulo {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    color: #64748b;
                    font-size: 12px;
                    gap: 5px;
                }

                .kpi-icono {
                    font-size: 19px;
                }

                .kpi-valor {
                    color: #1f2937;
                    font-size: 21px;
                    margin: 7px 0 0;
                    font-weight: 750;
                    overflow-wrap: anywhere;
                }

                .seccion-analisis {
                    display: grid;
                    grid-template-columns: 1.5fr 1fr;
                    gap: 10px;
                    margin-bottom: 10px;
                }

                .titulo-tarjeta {
                    color: #1f3b58;
                    font-size: 14px;
                    font-weight: 700;
                    margin: 0 0 9px;
                }

                .grafico-dashboard {
                    display: flex;
                    align-items: end;
                    gap: 10px;
                    height: 125px;
                    padding: 5px 2px 0;
                    overflow-x: auto;
                }

                .barra-dia {
                    min-width: 42px;
                    flex: 1;
                    height: 100%;
                    display: flex;
                    flex-direction: column;
                    justify-content: end;
                    align-items: center;
                    gap: 4px;
                }

                .barra-dia strong {
                    font-size: 9px;
                    color: #64748b;
                    white-space: nowrap;
                }

                .barra-visual {
                    width: 100%;
                    max-width: 48px;
                    border-radius: 5px 5px 0 0;
                    background: linear-gradient(180deg, #0891b2, #2563eb);
                    min-height: 4px;
                }

                .barra-dia small {
                    font-size: 10px;
                }

                .panel-derecho {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 10px;
                }

                .fila-pago {
                    margin-bottom: 11px;
                }

                .fila-pago-cabecera {
                    display: flex;
                    justify-content: space-between;
                    gap: 5px;
                    margin-bottom: 5px;
                    font-size: 11px;
                }

                .fondo-barra-pago {
                    height: 8px;
                    background: #e2e8f0;
                    border-radius: 10px;
                    overflow: hidden;
                }

                .relleno-barra-pago {
                    height: 100%;
                    border-radius: 10px;
                }

                .mejor-empleado {
                    background: linear-gradient(135deg, #1f3b58, #2563eb);
                    color: white;
                    border-radius: 10px;
                    padding: 12px;
                    display: flex;
                    flex-direction: column;
                    justify-content: center;
                    min-width: 0;
                }

                .mejor-empleado h3 {
                    font-size: 12px;
                    margin: 0 0 8px;
                }

                .mejor-empleado h2 {
                    font-size: 15px;
                    margin: 0 0 7px;
                    overflow-wrap: anywhere;
                }

                .mejor-empleado p {
                    font-size: 11px;
                    margin: 0;
                }

                .tablas-dashboard {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 10px;
                }

                .contenedor-tabla {
                    overflow: auto;
                    max-height: 145px;
                }

                .tabla-dashboard {
                    width: 100%;
                    border-collapse: collapse;
                    text-align: left;
                }

                .tabla-dashboard th {
                    position: sticky;
                    top: 0;
                    z-index: 1;
                    padding: 7px 8px;
                    background: #f1f5f9;
                    color: #475569;
                    font-size: 11px;
                    white-space: nowrap;
                    border-bottom: 1px solid #e2e8f0;
                }

                .tabla-dashboard td {
                    padding: 7px 8px;
                    border-bottom: 1px solid #e2e8f0;
                    font-size: 11px;
                    color: #334155;
                }

                .estado-dashboard {
                    padding: 30px;
                    text-align: center;
                }

                @media (max-width: 1000px) {
                    .panel-derecho {
                        grid-template-columns: 1fr;
                    }
                }

                @media (max-width: 700px) {
                    .dashboard-compacto {
                        padding: 10px;
                    }

                    .tarjetas-dashboard {
                        grid-template-columns: repeat(2, minmax(0, 1fr));
                    }

                    .seccion-analisis {
                        grid-template-columns: 1fr;
                    }

                    .panel-derecho {
                        grid-template-columns: 1fr 1fr;
                    }

                    .tablas-dashboard {
                        grid-template-columns: 1fr;
                    }

                    .encabezado-dashboard h1 {
                        font-size: 19px;
                    }
                }
            `}</style>

            {/* ENCABEZADO */}
            <div className="encabezado-dashboard">
                <div>
                    <h1>Dashboard</h1>
                    <p>Resumen y estadísticas de Minimercado JD</p>
                </div>

                <button
                    className="boton-actualizar"
                    onClick={actualizar}
                >
                    ↻ Actualizar
                </button>
            </div>

            {/* FILTROS */}
            <div className="filtros-dashboard">
                <div className="campo-fecha">
                    <label>Desde</label>
                    <input
                        type="date"
                        value={fechaInicio}
                        max={fechaFin}
                        onChange={e => setFechaInicio(e.target.value)}
                    />
                </div>

                <div className="campo-fecha">
                    <label>Hasta</label>
                    <input
                        type="date"
                        value={fechaFin}
                        min={fechaInicio}
                        max={hoy}
                        onChange={e => setFechaFin(e.target.value)}
                    />
                </div>

                <button
                    className="boton-actualizar boton-filtro"
                    onClick={actualizar}
                >
                    Aplicar filtro
                </button>
            </div>

            {/* TARJETAS PRINCIPALES */}
            <div className="tarjetas-dashboard">
                {tarjetas.map((item, index) => (
                    <div
                        key={index}
                        className="tarjeta-dashboard tarjeta-kpi"
                        style={{ borderLeftColor: item.color }}
                    >
                        <div className="kpi-titulo">
                            <span>{item.titulo}</span>
                            <span className="kpi-icono">{item.icono}</span>
                        </div>

                        <div className="kpi-valor">
                            {item.valor}
                        </div>
                    </div>
                ))}
            </div>

            {/* GRÁFICO, PAGOS Y MEJOR EMPLEADO */}
            <div className="seccion-analisis">

                <div className="tarjeta-dashboard">
                    <h3 className="titulo-tarjeta">📊 Ventas por día</h3>

                    {ventasPorDia.length === 0 ? (
                        <p>No hay ventas en este periodo.</p>
                    ) : (
                        <div className="grafico-dashboard">
                            {ventasPorDia.map((venta, index) => {
                                const altura = Math.max(
                                    (Number(venta.total) / maxVenta) * 95,
                                    4
                                );

                                return (
                                    <div className="barra-dia" key={index}>
                                        <strong>
                                            {formatoDinero(venta.total)}
                                        </strong>

                                        <div
                                            className="barra-visual"
                                            style={{ height: `${altura}px` }}
                                        />

                                        <small>
                                            {new Date(venta.fecha).toLocaleDateString('es-CO', {
                                                day: '2-digit',
                                                month: '2-digit',
                                                timeZone: 'America/Bogota'
                                            })}
                                        </small>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                <div className="panel-derecho">

                    {/* MÉTODOS DE PAGO */}
                    <div className="tarjeta-dashboard">
                        <h3 className="titulo-tarjeta">💳 Métodos de pago</h3>

                        {[
                            {
                                nombre: 'Efectivo',
                                valor: resumen.efectivo,
                                color: '#16a34a'
                            },
                            {
                                nombre: 'Transferencia',
                                valor: resumen.transferencia,
                                color: '#2563eb'
                            }
                        ].map((pago, index) => {
                            const porcentaje = totalVentas > 0
                                ? (Number(pago.valor) / totalVentas) * 100
                                : 0;

                            return (
                                <div className="fila-pago" key={index}>
                                    <div className="fila-pago-cabecera">
                                        <strong>{pago.nombre}</strong>
                                        <span>{porcentaje.toFixed(1)}%</span>
                                    </div>

                                    <div className="fondo-barra-pago">
                                        <div
                                            className="relleno-barra-pago"
                                            style={{
                                                width: `${Math.min(porcentaje, 100)}%`,
                                                background: pago.color
                                            }}
                                        />
                                    </div>

                                    <small>{formatoDinero(pago.valor)}</small>
                                </div>
                            );
                        })}
                    </div>

                    {/* MEJOR EMPLEADO */}
                    <div className="mejor-empleado">
                        <h3>🏆 Mejor empleado</h3>

                        {datos.mejorEmpleado ? (
                            <>
                                <h2>{datos.mejorEmpleado.nombre}</h2>
                                <p>
                                    {datos.mejorEmpleado.cantidadVentas} ventas
                                    {' · '}
                                    {formatoDinero(datos.mejorEmpleado.totalVentas)}
                                </p>
                            </>
                        ) : (
                            <p>No hay ventas en este periodo.</p>
                        )}
                    </div>

                </div>
            </div>

            {/* TABLAS COMPACTAS */}
            <div className="tablas-dashboard">

                {/* PRODUCTOS MÁS VENDIDOS */}
                <div className="tarjeta-dashboard">
                    <h3 className="titulo-tarjeta">🏆 Productos más vendidos</h3>

                    <div className="contenedor-tabla">
                        <table className="tabla-dashboard">
                            <thead>
                                <tr>
                                    <th>Producto</th>
                                    <th>Cantidad</th>
                                    <th>Importe</th>
                                </tr>
                            </thead>

                            <tbody>
                                {productosMasVendidos.map((p, i) => (
                                    <tr key={i}>
                                        <td>{p.producto}</td>
                                        <td>{p.cantidad}</td>
                                        <td>{formatoDinero(p.importe)}</td>
                                    </tr>
                                ))}

                                {productosMasVendidos.length === 0 && (
                                    <tr>
                                        <td colSpan="3">Sin registros</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* VENTAS POR EMPLEADO */}
                <div className="tarjeta-dashboard">
                    <h3 className="titulo-tarjeta">👥 Ventas por empleado</h3>

                    <div className="contenedor-tabla">
                        <table className="tabla-dashboard">
                            <thead>
                                <tr>
                                    <th>Empleado</th>
                                    <th>Ventas</th>
                                    <th>Total</th>
                                </tr>
                            </thead>

                            <tbody>
                                {ventasPorEmpleado.map((empleado, i) => (
                                    <tr key={i}>
                                        <td>{empleado.nombre}</td>
                                        <td>{empleado.cantidadVentas}</td>
                                        <td>{formatoDinero(empleado.totalVentas)}</td>
                                    </tr>
                                ))}

                                {ventasPorEmpleado.length === 0 && (
                                    <tr>
                                        <td colSpan="3">Sin registros</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* ALERTAS DE INVENTARIO */}
                <div className="tarjeta-dashboard">
                    <h3 className="titulo-tarjeta">⚠️ Alertas de inventario</h3>

                    <div className="contenedor-tabla">
                        <table className="tabla-dashboard">
                            <thead>
                                <tr>
                                    <th>Producto</th>
                                    <th>Stock actual</th>
                                    <th>Stock mínimo</th>
                                </tr>
                            </thead>

                            <tbody>
                                {productosBajoStock.map((p, i) => (
                                    <tr key={i}>
                                        <td>{p.descripcion}</td>
                                        <td style={{
                                            color: '#dc2626',
                                            fontWeight: 'bold'
                                        }}>
                                            {p.stock_actual}
                                        </td>
                                        <td>{p.stock_minimo}</td>
                                    </tr>
                                ))}

                                {productosBajoStock.length === 0 && (
                                    <tr>
                                        <td colSpan="3">
                                            No hay productos con stock bajo.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* ÚLTIMAS VENTAS */}
                <div className="tarjeta-dashboard">
                    <h3 className="titulo-tarjeta">🧾 Últimas ventas</h3>

                    <div className="contenedor-tabla">
                        <table className="tabla-dashboard">
                            <thead>
                                <tr>
                                    <th>Factura</th>
                                    <th>Fecha</th>
                                    <th>Cajero</th>
                                    <th>Método</th>
                                    <th>Estado</th>
                                    <th>Total</th>
                                </tr>
                            </thead>

                            <tbody>
                                {ultimasVentas.map((venta, i) => (
                                    <tr key={venta.id_venta || i}>
                                        <td>{venta.numero_factura}</td>

                                        <td>
                                            {new Date(venta.fecha_hora).toLocaleString('es-CO', {
                                                dateStyle: 'short',
                                                timeStyle: 'short',
                                                timeZone: 'America/Bogota'
                                            })}
                                        </td>

                                        <td>{venta.cajero}</td>
                                        <td>{venta.metodo_pago}</td>

                                        <td>
                                            <span style={{
                                                padding: '3px 6px',
                                                borderRadius: '5px',
                                                background: venta.estado === 'Completada'
                                                    ? '#dcfce7'
                                                    : '#fee2e2',
                                                color: venta.estado === 'Completada'
                                                    ? '#166534'
                                                    : '#991b1b'
                                            }}>
                                                {venta.estado}
                                            </span>
                                        </td>

                                        <td>{formatoDinero(venta.total)}</td>
                                    </tr>
                                ))}

                                {ultimasVentas.length === 0 && (
                                    <tr>
                                        <td colSpan="6">
                                            No hay ventas registradas.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

            </div>

        </div>
    );
}
