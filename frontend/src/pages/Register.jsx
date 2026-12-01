
import API_URL from '../config/api';
import { useState } from 'react';

export default function Register({ onVolverLogin }) {
    const [nombreNegocio, setNombreNegocio] = useState('');
    const [nombrePropietario, setNombrePropietario] = useState('');
    const [usuario, setUsuario] = useState('');
    const [contrasena, setContrasena] = useState('');
    const [confirmarContrasena, setConfirmarContrasena] = useState('');

    const [cargando, setCargando] = useState(false);
    const [mensaje, setMensaje] = useState({
        texto: '',
        tipo: ''
    });

    const [registroExitoso, setRegistroExitoso] = useState(null);

    const handleRegister = async (e) => {
        e.preventDefault();

        setMensaje({ texto: '', tipo: '' });

        if (contrasena.length < 12 || new TextEncoder().encode(contrasena).length > 72) {
            setMensaje({
                texto: 'Usa al menos 12 caracteres y como máximo 72 bytes.',
                tipo: 'error'
            });
            return;
        }

        if (contrasena !== confirmarContrasena) {
            setMensaje({
                texto: 'Las contraseñas no coinciden.',
                tipo: 'error'
            });
            return;
        }

        setCargando(true);

        try {
            const res = await fetch(
                `${API_URL}/api/auth/registro-negocio`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        nombreNegocio: nombreNegocio.trim(),
                        nombrePropietario: nombrePropietario.trim(),
                        usuario: usuario.trim(),
                        contrasena
                    })
                }
            );

            const data = await res.json();

            if (res.ok && data.success) {
                setRegistroExitoso({
                    negocio: data.negocio.nombre,
                    slug: data.negocio.slug,
                    estado: data.negocio.estado,
                    usuario: data.usuario.usuario
                });

                setNombreNegocio('');
                setNombrePropietario('');
                setUsuario('');
                setContrasena('');
                setConfirmarContrasena('');

                setMensaje({
                    texto: data.message,
                    tipo: 'success'
                });

            } else {
                setMensaje({
                    texto: data.message || 'No se pudo registrar el negocio.',
                    tipo: 'error'
                });
            }

        } catch (error) {
            console.error('Error al registrar negocio:', error);

            setMensaje({
                texto: 'No se pudo conectar con el servidor. Inténtalo nuevamente.',
                tipo: 'error'
            });

        } finally {
            setCargando(false);
        }
    };

    const estiloInput = {
        width: '100%',
        padding: '12px',
        border: '1px solid #cbd5e1',
        borderRadius: '8px',
        boxSizing: 'border-box',
        fontSize: '14px',
        outline: 'none'
    };

    return (
        <div className="registro-pagina" style={{
            width: '100%',
            minHeight: '100vh',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            padding: '25px',
            boxSizing: 'border-box',
            background: 'linear-gradient(135deg, #1f3b58, #0f172a)',
            fontFamily: 'Segoe UI, sans-serif'
        }}>

            <div style={{
                width: '100%',
                maxWidth: '460px',
                background: 'white',
                padding: '35px',
                borderRadius: '16px',
                boxShadow: '0 15px 45px rgba(0,0,0,0.25)',
                boxSizing: 'border-box'
            }}>

                <div style={{
                    textAlign: 'center',
                    marginBottom: '25px'
                }}>
                    <div style={{
                        width: '58px',
                        height: '58px',
                        borderRadius: '15px',
                        background: '#1f3b58',
                        color: 'white',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '23px',
                        fontWeight: 'bold',
                        margin: '0 auto 15px'
                    }}>
                        JD
                    </div>

                    <h2 style={{
                        margin: '0',
                        color: '#1f3b58'
                    }}>
                        Registrar mi negocio
                    </h2>

                    <p style={{
                        color: '#64748b',
                        fontSize: '13px',
                        marginTop: '8px'
                    }}>
                        Crea tu cuenta para comenzar a utilizar el sistema.
                    </p>
                </div>

                {mensaje.texto && (
                    <div style={{
                        padding: '12px',
                        borderRadius: '8px',
                        marginBottom: '18px',
                        fontSize: '13px',
                        background: mensaje.tipo === 'error'
                            ? '#fee2e2'
                            : '#dcfce7',
                        color: mensaje.tipo === 'error'
                            ? '#991b1b'
                            : '#166534'
                    }}>
                        {mensaje.texto}
                    </div>
                )}

                {registroExitoso ? (
                    <div>
                        <div style={{
                            textAlign: 'center',
                            padding: '15px',
                            background: '#f0fdf4',
                            borderRadius: '10px',
                            marginBottom: '20px'
                        }}>
                            <div style={{
                                fontSize: '35px',
                                marginBottom: '8px'
                            }}>
                                ✓
                            </div>

                            <h3 style={{
                                margin: '0 0 7px',
                                color: '#166534'
                            }}>
                                ¡Registro recibido!
                            </h3>

                            <p style={{
                                fontSize: '13px',
                                color: '#166534',
                                margin: 0
                            }}>
                                Tu negocio está pendiente de autorización.
                            </p>
                        </div>

                        <div style={{
                            background: '#f8fafc',
                            border: '1px solid #e2e8f0',
                            padding: '16px',
                            borderRadius: '10px',
                            fontSize: '14px'
                        }}>
                            <p>
                                <strong>Negocio:</strong><br />
                                {registroExitoso.negocio}
                            </p>

                            <p>
                                <strong>Identificador del negocio:</strong><br />
                                <span style={{
                                    color: '#2563eb',
                                    fontWeight: 'bold',
                                    wordBreak: 'break-all'
                                }}>
                                    {registroExitoso.slug}
                                </span>
                            </p>

                            <p>
                                <strong>Usuario:</strong><br />
                                <span style={{
                                    color: '#2563eb',
                                    fontWeight: 'bold'
                                }}>
                                    {registroExitoso.usuario}
                                </span>
                            </p>

                            <p style={{ marginBottom: 0 }}>
                                <strong>Estado:</strong> Pendiente
                            </p>
                        </div>

                        <p style={{
                            color: '#64748b',
                            fontSize: '12px',
                            lineHeight: 1.6,
                            margin: '18px 0'
                        }}>
                            Guarda tu identificador y usuario. Cuando el
                            superadministrador autorice tu negocio, podrás
                            iniciar sesión con estos datos y tu contraseña.
                        </p>

                        <button
                            type="button"
                            onClick={onVolverLogin}
                            style={{
                                width: '100%',
                                padding: '13px',
                                background: '#1f3b58',
                                color: 'white',
                                border: 'none',
                                borderRadius: '8px',
                                cursor: 'pointer',
                                fontWeight: 'bold'
                            }}
                        >
                            Volver al inicio de sesión
                        </button>
                    </div>
                ) : (
                    <form onSubmit={handleRegister}>
                        <label className="registro-usuario">Usuario de acceso
                            <input value={usuario} onChange={event => setUsuario(event.target.value)} style={estiloInput}
                                minLength={3} maxLength={50} autoComplete="username" required />
                        </label>

                        <div style={{ marginBottom: '17px' }}>
                            <label style={{
                                display: 'block',
                                fontSize: '13px',
                                fontWeight: 'bold',
                                marginBottom: '7px',
                                color: '#334155'
                            }}>
                                Nombre del negocio
                            </label>

                            <input
                                type="text"
                                value={nombreNegocio}
                                onChange={(e) => setNombreNegocio(e.target.value)}
                                placeholder="Ej. Minimercado San José"
                                maxLength={150}
                                required
                                style={estiloInput}
                            />
                        </div>

                        <div style={{ marginBottom: '17px' }}>
                            <label style={{
                                display: 'block',
                                fontSize: '13px',
                                fontWeight: 'bold',
                                marginBottom: '7px',
                                color: '#334155'
                            }}>
                                Nombre completo del propietario
                            </label>

                            <input
                                type="text"
                                value={nombrePropietario}
                                onChange={(e) => setNombrePropietario(e.target.value)}
                                placeholder="Ej. Juan Pérez"
                                maxLength={100}
                                required
                                style={estiloInput}
                            />
                        </div>

                        <div style={{ marginBottom: '17px' }}>
                            <label style={{
                                display: 'block',
                                fontSize: '13px',
                                fontWeight: 'bold',
                                marginBottom: '7px',
                                color: '#334155'
                            }}>
                                Contraseña
                            </label>

                            <input
                                type="password"
                                value={contrasena}
                                onChange={(e) => setContrasena(e.target.value)}
                                placeholder="Mínimo 8 caracteres"
                                minLength={12}
                                required
                                style={estiloInput}
                            />
                        </div>

                        <div style={{ marginBottom: '22px' }}>
                            <label style={{
                                display: 'block',
                                fontSize: '13px',
                                fontWeight: 'bold',
                                marginBottom: '7px',
                                color: '#334155'
                            }}>
                                Confirmar contraseña
                            </label>

                            <input
                                type="password"
                                value={confirmarContrasena}
                                onChange={(e) => setConfirmarContrasena(e.target.value)}
                                placeholder="Repite tu contraseña"
                                minLength={12}
                                required
                                style={estiloInput}
                            />
                        </div>

                        <button
                            type="submit"
                            disabled={cargando}
                            style={{
                                width: '100%',
                                padding: '13px',
                                background: cargando ? '#94a3b8' : '#2563eb',
                                color: 'white',
                                border: 'none',
                                borderRadius: '8px',
                                fontSize: '14px',
                                fontWeight: 'bold',
                                cursor: cargando ? 'not-allowed' : 'pointer'
                            }}
                        >
                            {cargando ? 'Registrando negocio...' : 'Crear cuenta'}
                        </button>

                    </form>
                )}

                {!registroExitoso && (
                    <div style={{
                        textAlign: 'center',
                        marginTop: '22px'
                    }}>
                        <button
                            type="button"
                            onClick={onVolverLogin}
                            style={{
                                background: 'none',
                                border: 'none',
                                color: '#2563eb',
                                cursor: 'pointer',
                                fontSize: '13px'
                            }}
                        >
                            Ya tengo una cuenta. Iniciar sesión
                        </button>
                    </div>
                )}

            </div>
        </div>
    );
}
