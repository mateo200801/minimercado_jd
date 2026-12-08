
import { useCallback, useState, useEffect } from 'react';
import API_URL, { apiFetch } from '../config/api';
import { nombreNegocioVisible } from '../utils/nombreNegocio';
import Notificaciones from '../components/Notificaciones';
import CambiarContrasenaAdmin from '../components/CambiarContrasenaAdmin';

export default function GestionPersonal({ onContrasenaCambiada }) {
    const sesion = JSON.parse(
        localStorage.getItem('sesion_pos') || '{}'
    );

    const token = sesion?.token || '';
    const [usuarios, setUsuarios] = useState([]);

    const permisosPredeterminados = ['pos', 'inventario', 'historial'];

    const modulosDisponibles = [
        { id: 'dashboard', nombre: 'Dashboard' },
        { id: 'pos', nombre: 'Punto de venta' },
        { id: 'inventario', nombre: 'Inventario' },
        { id: 'historial', nombre: 'Historial de ventas' },
        { id: 'corte', nombre: 'Corte de caja' }
    ];

    const [form, setForm] = useState({
        nombre: '',
        usuario: '',
        contrasena: '',
        id_rol: 2,
        permisos: [...permisosPredeterminados]
    });

    const [editandoId, setEditandoId] = useState(null);
    const [loading, setLoading] = useState(false);
    const [accionUsuarioId, setAccionUsuarioId] = useState(null);
    const [recuperacion, setRecuperacion] = useState(null);
    const [copiado, setCopiado] = useState(false);
    const [mostrarCambioAdmin, setMostrarCambioAdmin] = useState(false);
    const [mostrarFormulario, setMostrarFormulario] = useState(false);
    const [mensaje, setMensaje] = useState('');
    const [tipoNotificacion, setTipoNotificacion] = useState('exito');

    const [mostrarModalDespedir, setMostrarModalDespedir] = useState(false);
    const [usuarioDespedir, setUsuarioDespedir] = useState(null);

    const mostrarNotificacion = useCallback((texto, tipo = 'exito') => {
        setMensaje(texto);
        setTipoNotificacion(tipo);
    }, []);

    const cerrarNotificacion = () => {
        setMensaje('');
    };

    // ==========================================
    // CARGAR PERSONAL
    // ==========================================

    const cargarUsuarios = useCallback(async signal => {
        try {
            const res = await apiFetch(`${API_URL}/api/usuarios`, {
                signal,
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });

            const data = await res.json();
            if (signal?.aborted) return;

            if (!res.ok || !data.success) {
                mostrarNotificacion(
                    data.message || 'No se pudo cargar el personal.',
                    'error'
                );
                return;
            }

            setUsuarios(data.usuarios || []);

        } catch (error) {
            if (signal?.aborted) return;
            console.error('Error al cargar usuarios:', error);
            mostrarNotificacion(
                'Error de conexión al cargar el personal.',
                'error'
            );
        }
    }, [mostrarNotificacion, token]);

    useEffect(() => {
        const controller = new AbortController();
        const inicio = window.setTimeout(() => cargarUsuarios(controller.signal));
        return () => {
            window.clearTimeout(inicio);
            controller.abort();
        };
    }, [cargarUsuarios]);

    // ==========================================
    // LIMPIAR FORMULARIO
    // ==========================================

    const limpiarFormulario = () => {
        setForm({
            nombre: '',
            usuario: '',
            contrasena: '',
            id_rol: 2,
            permisos: [...permisosPredeterminados]
        });

        setEditandoId(null);
    };

    // ==========================================
    // CREAR O ACTUALIZAR USUARIO
    // ==========================================

    const guardarUsuario = async (e) => {
        e.preventDefault();

        if (loading) return;

        setLoading(true);

        const url = editandoId
            ? `${API_URL}/api/usuarios/${editandoId}`
            : `${API_URL}/api/usuarios`;

        const metodo = editandoId ? 'PUT' : 'POST';

        try {
            const res = await apiFetch(url, {
                method: metodo,
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${sesion?.token || ''}`
                },
                body: JSON.stringify(form)
            });

            const data = await res.json();

            if (res.ok && data.success) {
                mostrarNotificacion(
                    editandoId
                        ? '¡Usuario modificado correctamente!'
                        : '¡Cajero registrado correctamente!',
                    'exito'
                );

                limpiarFormulario();
                setMostrarFormulario(false);

                await cargarUsuarios();

            } else {
                mostrarNotificacion(
                    data.message || 'Error al procesar la solicitud.',
                    'error'
                );
            }

        } catch (error) {
            console.error('Error al guardar usuario:', error);
            mostrarNotificacion(
                'Error de conexión con el servidor.',
                'error'
            );

        } finally {
            setLoading(false);
        }
    };

    // ==========================================
    // EDITAR USUARIO
    // ==========================================

    const iniciarEdicion = (u) => {
        if (Number(u.activo) !== 1) {
            mostrarNotificacion(
                'Primero debes reactivar al cajero para modificarlo.',
                'advertencia'
            );
            return;
        }

        setEditandoId(u.id_usuario);

        setForm({
            nombre: u.nombre || '',
            usuario: u.usuario || '',
            contrasena: '',
            id_rol: Number(u.id_rol),
            permisos: Array.isArray(u.permisos)
                ? [...u.permisos]
                : [...permisosPredeterminados]
        });

        setMostrarFormulario(true);
    };

    // ==========================================
    // SOLICITAR DESACTIVACIÓN
    // ==========================================

    const despedirCajero = (id, nombre) => {
        setUsuarioDespedir({ id, nombre });
        setMostrarModalDespedir(true);
    };

    // ==========================================
    // DESACTIVAR CAJERO
    // Conserva ventas e historial
    // ==========================================

    const confirmarDespedirCajero = async () => {
        if (!usuarioDespedir || accionUsuarioId !== null) return;

        const id = usuarioDespedir.id;

        setAccionUsuarioId(id);

        try {
            const res = await apiFetch(
                `${API_URL}/api/usuarios/${id}`,
                {
                    method: 'DELETE',
                    headers: {
                        Authorization: `Bearer ${sesion?.token || ''}`
                    }
                }
            );

            const data = await res.json();

            if (res.ok && data.success) {
                mostrarNotificacion(
                    'Cajero desactivado. Sus ventas y registros históricos se conservaron.',
                    'exito'
                );

                setMostrarModalDespedir(false);
                setUsuarioDespedir(null);

                await cargarUsuarios();

            } else {
                mostrarNotificacion(
                    data.message || 'No se pudo desactivar el cajero.',
                    'error'
                );
            }

        } catch (error) {
            console.error('Error al desactivar cajero:', error);
            mostrarNotificacion(
                'Error de conexión con el servidor.',
                'error'
            );

        } finally {
            setAccionUsuarioId(null);
            setMostrarModalDespedir(false);
            setUsuarioDespedir(null);
        }
    };

    // ==========================================
    // REACTIVAR CAJERO
    // ==========================================

    const reactivarCajero = async (id, nombre) => {
        if (accionUsuarioId !== null) return;

        setAccionUsuarioId(id);

        try {
            const res = await apiFetch(
                `${API_URL}/api/usuarios/${id}/activar`,
                {
                    method: 'PUT',
                    headers: {
                        Authorization: `Bearer ${sesion?.token || ''}`
                    }
                }
            );

            const data = await res.json();

            if (res.ok && data.success) {
                mostrarNotificacion(
                    `${nombre} ha sido reactivado correctamente.`,
                    'exito'
                );

                await cargarUsuarios();

            } else {
                mostrarNotificacion(
                    data.message || 'No se pudo reactivar el cajero.',
                    'error'
                );
            }

        } catch (error) {
            console.error('Error al reactivar cajero:', error);
            mostrarNotificacion(
                'Error de conexión con el servidor.',
                'error'
            );

        } finally {
            setAccionUsuarioId(null);
        }
    };

    // ==========================================
    // CAMBIAR PERMISOS
    // ==========================================

    const cambiarPermiso = (modulo, marcado) => {
        const permisosActuales = form.permisos || [];

        const nuevosPermisos = marcado
            ? [...new Set([...permisosActuales, modulo])]
            : permisosActuales.filter(p => p !== modulo);

        setForm({
            ...form,
            permisos: nuevosPermisos
        });
    };

    // ==========================================
    // INTERFAZ
    // ==========================================

    async function generarCodigo(usuario) {
        if (accionUsuarioId !== null) return;
        setAccionUsuarioId(usuario.id_usuario);
        try {
            const response = await apiFetch(API_URL + '/api/usuarios/' + usuario.id_usuario + '/recuperacion', {
                method: 'POST', headers: { Authorization: 'Bearer ' + token }
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.codigo) throw new Error(data.message || 'No se pudo generar el código.');
            setCopiado(false);
            setRecuperacion(data);
        } catch (err) {
            mostrarNotificacion(err.message, 'error');
        } finally {
            setAccionUsuarioId(null);
        }
    }

    return (
        <div className="gestion-personal" style={{
            padding: '30px',
            fontFamily: 'Segoe UI, sans-serif',
            background: '#f8fafc',
            minHeight: '100vh',
            boxSizing: 'border-box'
        }}>

            <Notificaciones
                mensaje={mensaje}
                tipo={tipoNotificacion}
                onCerrar={cerrarNotificacion}
            />

            {recuperacion && <dialog className="jd-recovery-dialog" aria-labelledby="jd-recovery-title"
                ref={node => { if (node && !node.open) node.showModal(); }} onClose={() => setRecuperacion(null)}>
                <h2 id="jd-recovery-title">Código de recuperación</h2>
                <p>Entrégaselo en privado a <strong>{recuperacion.usuario}</strong> del negocio <strong>{nombreNegocioVisible(recuperacion)}</strong>.
                    Vence en {recuperacion.minutos} minutos. Si generas otro código, este deja de funcionar.</p>
                <label htmlFor="jd-codigo-vendedor">Código temporal</label>
                <input id="jd-codigo-vendedor" readOnly value={recuperacion.codigo} onFocus={event => event.target.select()} />
                <div className="jd-recovery-actions">
                    <button type="button" onClick={async () => {
                        try {
                            await navigator.clipboard.writeText(recuperacion.codigo);
                            setCopiado(true);
                        } catch {
                            document.getElementById('jd-codigo-vendedor')?.focus();
                        }
                    }}>{copiado ? 'Copiado' : 'Copiar código'}</button>
                    <button type="button" onClick={() => setRecuperacion(null)}>Cerrar</button>
                </div>
            </dialog>}

            {/* MODAL DE DESACTIVACIÓN */}
            {mostrarModalDespedir && usuarioDespedir && (
                <div style={{
                    position: 'fixed',
                    inset: 0,
                    background: 'rgba(15, 23, 42, 0.55)',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    zIndex: 9999,
                    padding: '20px'
                }}>
                    <div style={{
                        background: 'white',
                        width: '100%',
                        maxWidth: '420px',
                        padding: '30px',
                        borderRadius: '18px',
                        textAlign: 'center',
                        boxShadow: '0 20px 60px rgba(0,0,0,0.2)'
                    }}>
                        <div style={{
                            width: '55px',
                            height: '55px',
                            margin: '0 auto 15px',
                            borderRadius: '50%',
                            background: '#fff1f0',
                            color: '#dc2626',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '28px',
                            fontWeight: 'bold'
                        }}>
                            !
                        </div>

                        <h3 style={{
                            color: '#1e293b',
                            margin: '0 0 10px'
                        }}>
                            ¿Desactivar cajero?
                        </h3>

                        <p style={{
                            color: '#64748b',
                            fontSize: '14px',
                            lineHeight: 1.6
                        }}>
                            ¿Estás seguro de que deseas desactivar a
                            <strong> {usuarioDespedir.nombre}</strong>?
                        </p>

                        <div style={{
                            background: '#eff6ff',
                            padding: '12px',
                            borderRadius: '8px',
                            color: '#1d4ed8',
                            fontSize: '13px',
                            lineHeight: 1.5,
                            marginTop: '15px'
                        }}>
                            Su cuenta perderá el acceso al sistema, pero sus ventas
                            y registros históricos se conservarán. Podrás reactivarlo
                            posteriormente.
                        </div>

                        <div style={{
                            display: 'flex',
                            gap: '12px',
                            marginTop: '25px'
                        }}>
                            <button
                                type="button"
                                disabled={accionUsuarioId !== null}
                                onClick={() => {
                                    setMostrarModalDespedir(false);
                                    setUsuarioDespedir(null);
                                }}
                                style={{
                                    flex: 1,
                                    padding: '12px',
                                    border: 'none',
                                    borderRadius: '9px',
                                    background: '#e2e8f0',
                                    color: '#334155',
                                    fontWeight: 'bold',
                                    cursor: 'pointer'
                                }}
                            >
                                Cancelar
                            </button>

                            <button
                                type="button"
                                disabled={accionUsuarioId !== null}
                                onClick={confirmarDespedirCajero}
                                style={{
                                    flex: 1,
                                    padding: '12px',
                                    border: 'none',
                                    borderRadius: '9px',
                                    background: '#dc2626',
                                    color: 'white',
                                    fontWeight: 'bold',
                                    cursor: 'pointer',
                                    opacity: accionUsuarioId !== null ? 0.6 : 1
                                }}
                            >
                                {accionUsuarioId !== null
                                    ? 'Procesando...'
                                    : 'Sí, desactivar'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ENCABEZADO */}
            <h2 style={{
                color: '#1e293b',
                marginTop: 0,
                marginBottom: '20px'
            }}>
                👥 Gestión de Personal
            </h2>

            <button type="button" className="jd-recovery-trigger jd-cambiar-mi-clave" onClick={() => setMostrarCambioAdmin(true)}>
                Cambiar mi contraseña
            </button>
            {mostrarCambioAdmin && <CambiarContrasenaAdmin token={token} onCerrar={() => setMostrarCambioAdmin(false)}
                onCambiada={onContrasenaCambiada} />}

            {/* TABLA DE EMPLEADOS */}
            <div style={{
                background: 'white',
                borderRadius: '12px',
                padding: '20px',
                boxShadow: '0 4px 6px rgba(0,0,0,0.05)',
                marginBottom: '30px',
                overflowX: 'auto'
            }}>
                <h3 style={{
                    marginTop: 0,
                    color: '#1e293b',
                    marginBottom: '15px'
                }}>
                    📋 Personal Registrado en el Sistema
                </h3>

                <table style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    textAlign: 'left',
                    fontSize: '14px',
                    minWidth: '750px'
                }}>
                    <thead>
                        <tr style={{
                            background: '#f1f5f9',
                            borderBottom: '2px solid #cbd5e1'
                        }}>
                            <th style={thStyle}>ID</th>
                            <th style={thStyle}>NOMBRE COMPLETO</th>
                            <th style={thStyle}>USUARIO</th>
                            <th style={thStyle}>ROL</th>
                            <th style={thStyle}>ESTADO</th>
                            <th style={{ ...thStyle, textAlign: 'center' }}>
                                ACCIONES
                            </th>
                        </tr>
                    </thead>

                    <tbody>
                        {usuarios.map(u => {
                            const estaActivo = Number(u.activo) === 1;
                            const esAdmin = Number(u.id_rol) === 1;

                            return (
                                <tr
                                    key={u.id_usuario}
                                    style={{
                                        borderBottom: '1px solid #e2e8f0',
                                        background: estaActivo ? 'white' : '#fafafa'
                                    }}
                                >
                                    <td style={tdStyle}>
                                        {u.id_usuario}
                                    </td>

                                    <td style={{
                                        ...tdStyle,
                                        fontWeight: 'bold',
                                        color: estaActivo ? '#1e293b' : '#94a3b8'
                                    }}>
                                        {u.nombre}
                                    </td>

                                    <td style={tdStyle}>
                                        {u.usuario}
                                    </td>

                                    <td style={tdStyle}>
                                        <span style={{
                                            padding: '4px 8px',
                                            borderRadius: '4px',
                                            background: esAdmin ? '#dbeafe' : '#f1f5f9',
                                            color: esAdmin ? '#1d4ed8' : '#475569',
                                            fontWeight: 'bold'
                                        }}>
                                            {esAdmin ? 'ADMIN' : 'CAJERO'}
                                        </span>
                                    </td>

                                    <td style={tdStyle}>
                                        <span style={{
                                            display: 'inline-block',
                                            padding: '5px 10px',
                                            borderRadius: '20px',
                                            background: estaActivo ? '#dcfce7' : '#fee2e2',
                                            color: estaActivo ? '#166534' : '#b91c1c',
                                            fontSize: '12px',
                                            fontWeight: 'bold'
                                        }}>
                                            {estaActivo ? '● Activo' : '● Desactivado'}
                                        </span>
                                    </td>

                                    <td style={{
                                        ...tdStyle,
                                        textAlign: 'center'
                                    }}>
                                        <div style={{
                                            display: 'flex',
                                            gap: '8px',
                                            flexWrap: 'wrap',
                                            justifyContent: 'center',
                                            alignItems: 'center'
                                        }}>
                                            {estaActivo && (
                                                <button
                                                    type="button"
                                                    onClick={() => iniciarEdicion(u)}
                                                    style={{
                                                        background: '#0284c7',
                                                        color: 'white',
                                                        border: 'none',
                                                        padding: '7px 11px',
                                                        borderRadius: '6px',
                                                        fontWeight: 'bold',
                                                        cursor: 'pointer'
                                                    }}
                                                >
                                                    ✏️ Modificar
                                                </button>
                                            )}

                                            {Number(u.id_rol) === 2 && estaActivo && (
                                                <button type="button" className="jd-recovery-trigger" disabled={accionUsuarioId !== null}
                                                    onClick={() => generarCodigo(u)}>Generar código</button>
                                            )}

                                            {!esAdmin && estaActivo && (
                                                <button
                                                    type="button"
                                                    disabled={accionUsuarioId !== null}
                                                    onClick={() => despedirCajero(
                                                        u.id_usuario,
                                                        u.nombre
                                                    )}
                                                    style={{
                                                        background: '#dc2626',
                                                        color: 'white',
                                                        border: 'none',
                                                        padding: '7px 11px',
                                                        borderRadius: '6px',
                                                        fontWeight: 'bold',
                                                        cursor: 'pointer',
                                                        opacity: accionUsuarioId !== null ? 0.6 : 1
                                                    }}
                                                >
                                                    Desactivar
                                                </button>
                                            )}

                                            {!esAdmin && !estaActivo && (
                                                <button
                                                    type="button"
                                                    disabled={accionUsuarioId !== null}
                                                    onClick={() => reactivarCajero(
                                                        u.id_usuario,
                                                        u.nombre
                                                    )}
                                                    style={{
                                                        background: '#16a34a',
                                                        color: 'white',
                                                        border: 'none',
                                                        padding: '7px 11px',
                                                        borderRadius: '6px',
                                                        fontWeight: 'bold',
                                                        cursor: 'pointer',
                                                        opacity: accionUsuarioId !== null ? 0.6 : 1
                                                    }}
                                                >
                                                    {accionUsuarioId === u.id_usuario
                                                        ? 'Procesando...'
                                                        : '↻ Reactivar'}
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}

                        {usuarios.length === 0 && (
                            <tr>
                                <td
                                    colSpan="6"
                                    style={{
                                        ...tdStyle,
                                        textAlign: 'center',
                                        padding: '30px'
                                    }}
                                >
                                    No hay personal registrado.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>

                {/* BOTÓN CONTRATAR */}
                {!mostrarFormulario && (
                    <div style={{
                        textAlign: 'center',
                        marginTop: '25px'
                    }}>
                        <button
                            type="button"
                            onClick={() => {
                                limpiarFormulario();
                                setMostrarFormulario(true);
                            }}
                            style={{
                                background: '#16a34a',
                                color: 'white',
                                border: 'none',
                                padding: '12px 30px',
                                borderRadius: '8px',
                                fontWeight: 'bold',
                                fontSize: '15px',
                                cursor: 'pointer',
                                boxShadow: '0 4px 6px rgba(0,0,0,0.1)'
                            }}
                        >
                            ➕ Contratar Nuevo Cajero
                        </button>
                    </div>
                )}
            </div>

            {/* FORMULARIO DE CONTRATACIÓN / EDICIÓN */}
            {mostrarFormulario && (
                <div style={{
                    background: 'white',
                    padding: '25px',
                    borderRadius: '12px',
                    boxShadow: '0 4px 6px rgba(0,0,0,0.05)',
                    maxWidth: '600px',
                    margin: '0 auto',
                    border: '2px solid #16a34a'
                }}>
                    <div style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: '15px'
                    }}>
                        <h3 style={{
                            margin: 0,
                            color: '#16a34a'
                        }}>
                            {editandoId
                                ? '✏️ Modificar Datos del Cajero'
                                : '➕ Formulario de Contratación'}
                        </h3>

                        <button
                            type="button"
                            onClick={() => {
                                setMostrarFormulario(false);
                                limpiarFormulario();
                            }}
                            style={{
                                background: '#64748b',
                                color: 'white',
                                border: 'none',
                                padding: '5px 10px',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontWeight: 'bold',
                                fontSize: '12px'
                            }}
                        >
                            ✕ Cancelar
                        </button>
                    </div>

                    <form
                        onSubmit={guardarUsuario}
                        style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '15px'
                        }}
                    >
                        <div>
                            <label style={labelStyle}>
                                Nombre Completo:
                            </label>

                            <input
                                type="text"
                                placeholder="Ej. Carlos Pérez"
                                value={form.nombre}
                                onChange={e => setForm({
                                    ...form,
                                    nombre: e.target.value
                                })}
                                required
                                style={inputStyle}
                            />
                        </div>

                        <div>
                            <label style={labelStyle}>
                                Usuario de Acceso:
                            </label>

                            <input
                                type="text"
                                placeholder="Ej. cperez"
                                value={form.usuario}
                                onChange={e => setForm({
                                    ...form,
                                    usuario: e.target.value
                                })}
                                required
                                style={inputStyle}
                            />
                        </div>

                        <div>
                            <label style={labelStyle}>
                                {editandoId
                                    ? 'Nueva Contraseña (Dejar en blanco si no se cambia):'
                                    : 'Contraseña Inicial:'}
                            </label>

                            <input
                                type="password"
                                placeholder="••••••••"
                                value={form.contrasena}
                                onChange={e => setForm({
                                    ...form,
                                    contrasena: e.target.value
                                })}
                                minLength={6} maxLength={72}
                                placeholder="Mínimo 6 caracteres"
                                required={!editandoId}
                                style={inputStyle}
                            />
                        </div>

                        {/* ROL */}
                        <div>
                            <label style={labelStyle}>
                                Rol en el Sistema:
                            </label>

                            <select
                                value={form.id_rol}
                                disabled
                                style={{
                                    ...inputStyle,
                                    background: '#f1f5f9',
                                    cursor: 'not-allowed'
                                }}
                            >
                                <option value={2}>
                                    CAJERO (Acceso según permisos)
                                </option>
                            </select>

                            <p style={{
                                fontSize: '12px',
                                color: '#64748b',
                                margin: '6px 0 0'
                            }}>
                                Las cuentas creadas desde Gestión de Personal
                                son cuentas de cajero. El administrador del
                                negocio conserva su cuenta principal.
                            </p>
                        </div>

                        {/* PERMISOS */}
                        <div style={{
                            background: '#f8fafc',
                            border: '1px solid #cbd5e1',
                            borderRadius: '10px',
                            padding: '18px'
                        }}>
                            <h4 style={{
                                margin: '0 0 8px',
                                color: '#1e293b',
                                fontSize: '15px'
                            }}>
                                🔐 Permisos del cajero
                            </h4>

                            <p style={{
                                margin: '0 0 15px',
                                color: '#64748b',
                                fontSize: '13px'
                            }}>
                                Selecciona los módulos a los que podrá acceder
                                este cajero:
                            </p>

                            <div style={{
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '12px'
                            }}>
                                {modulosDisponibles.map(modulo => (
                                    <label
                                        key={modulo.id}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '10px',
                                            color: '#334155',
                                            fontSize: '14px',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={(form.permisos || []).includes(modulo.id)}
                                            onChange={e => cambiarPermiso(
                                                modulo.id,
                                                e.target.checked
                                            )}
                                            style={{
                                                width: '17px',
                                                height: '17px',
                                                cursor: 'pointer',
                                                accentColor: '#16a34a'
                                            }}
                                        />

                                        {modulo.nombre}
                                    </label>
                                ))}
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={loading}
                            style={{
                                background: '#16a34a',
                                color: 'white',
                                padding: '12px',
                                border: 'none',
                                borderRadius: '8px',
                                fontWeight: 'bold',
                                cursor: loading ? 'not-allowed' : 'pointer',
                                fontSize: '15px',
                                opacity: loading ? 0.7 : 1
                            }}
                        >
                            {loading
                                ? 'Guardando...'
                                : (editandoId
                                    ? 'Guardar Cambios'
                                    : 'Confirmar Contratación')}
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
}

const labelStyle = {
    display: 'block',
    fontSize: '13px',
    fontWeight: 'bold',
    marginBottom: '5px',
    color: '#475569'
};

const inputStyle = {
    padding: '10px',
    borderRadius: '6px',
    border: '1px solid #cbd5e1',
    width: '100%',
    boxSizing: 'border-box',
    background: 'white'
};

const thStyle = {
    padding: '12px 15px',
    color: '#475569',
    fontSize: '13px'
};

const tdStyle = {
    padding: '12px 15px',
    color: '#475569',
    verticalAlign: 'middle'
};
