
import API_URL from '../config/api';
import { useState } from 'react';
import './Login.css';

export default function Login({ onLogin, onIrRegistro }) {
    const [slug, setSlug] = useState('');
    const [usuario, setUsuario] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [cargando, setCargando] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setCargando(true);

        try {
            const res = await fetch(`${API_URL}/api/auth/login`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    slug: slug.trim(),
                    usuario: usuario.trim(),
                    contrasena: password
                })
            });

            const data = await res.json();

            if (!res.ok || !data.success) {
                setError(
                    data.message ||
                    data.error?.message ||
                    'No se pudo iniciar sesión.'
                );
                return;
            }

            if (!data.token || !data.usuario || !data.negocio) {
                setError('El servidor no devolvió todos los datos necesarios para iniciar sesión.');
                return;
            }

            const esAdmin = Number(data.usuario.id_rol) === 1;

            const sesion = {
                token: data.token,

                negocio: {
                    id_negocio: data.negocio.id_negocio,
                    nombre: data.negocio.nombre,
                    slug: data.negocio.slug
                },

                usuario: {
                    id_usuario: data.usuario.id_usuario,
                    id_negocio: data.usuario.id_negocio,
                    nombre: data.usuario.nombre,
                    usuario: data.usuario.usuario,
                    rol: esAdmin ? 'ADMIN' : 'CAJERO',
                    id_rol: data.usuario.id_rol,
                    permisos: data.usuario.permisos || []
                }
            };

            localStorage.setItem(
                'sesion_pos',
                JSON.stringify(sesion)
            );

            onLogin(sesion);

        } catch (err) {
            console.error('Error al iniciar sesión:', err);

            setError(
                'No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo nuevamente.'
            );

        } finally {
            setCargando(false);
        }
    };

    return (
        <div className="login-pagina">

            {/* PANEL DE PRESENTACIÓN */}
            <div className="login-presentacion">

                <div className="login-marca">
                    <div className="login-logo">JD</div>
                    <span>MINIMERCADO JD</span>
                </div>

                <div className="login-mensaje">
                    <span className="login-etiqueta">
                        SISTEMA DE GESTIÓN COMERCIAL
                    </span>

                    <h1>
                        Todo tu negocio,
                        <br />
                        en un solo lugar.
                    </h1>

                    <p>
                        Administra tus ventas, inventario y operaciones
                        de manera sencilla y organizada.
                    </p>
                </div>

                <div className="login-pie-presentacion">
                    <span>MINIMERCADO JD</span>
                    <span>Gestión inteligente para tu negocio</span>
                </div>

            </div>

            {/* PANEL DE INICIO DE SESIÓN */}
            <div className="login-contenedor">

                <div className="login-formulario">

                    <div className="login-bienvenida">
                        <span className="login-icono-usuario">↗</span>

                        <h2>Bienvenido</h2>

                        <p>
                            Ingresa los datos de tu negocio para acceder al sistema.
                        </p>
                    </div>

                    {error && (
                        <div className="login-error">
                            <span>!</span>
                            {error}
                        </div>
                    )}

                    <form onSubmit={handleSubmit}>

                        <div className="login-campo">
                            <label htmlFor="slug">
                                Identificador del negocio
                            </label>

                            <input
                                id="slug"
                                type="text"
                                value={slug}
                                onChange={(e) => setSlug(e.target.value)}
                                placeholder="Ej. minimercado-san-jose-..."
                                autoComplete="organization"
                                required
                            />
                        </div>

                        <div className="login-campo">
                            <label htmlFor="usuario">
                                Nombre de usuario
                            </label>

                            <input
                                id="usuario"
                                type="text"
                                value={usuario}
                                onChange={(e) => setUsuario(e.target.value)}
                                placeholder="Ingresa tu usuario"
                                autoComplete="username"
                                required
                            />
                        </div>

                        <div className="login-campo">
                            <label htmlFor="password">
                                Contraseña
                            </label>

                            <input
                                id="password"
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Ingresa tu contraseña"
                                autoComplete="current-password"
                                required
                            />
                        </div>

                        <button
                            className="login-boton"
                            type="submit"
                            disabled={cargando}
                            style={{
                                opacity: cargando ? 0.7 : 1,
                                cursor: cargando ? 'not-allowed' : 'pointer'
                            }}
                        >
                            {cargando ? 'Verificando...' : 'Iniciar sesión'}
                            {!cargando && <span>→</span>}
                        </button>

                    </form>

                    <div className="login-separador"></div>

                    <p className="login-seguridad">
                        Acceso privado para personal autorizado
                    </p>

                    {onIrRegistro && (
                        <div style={{
                            textAlign: 'center',
                            marginTop: '20px'
                        }}>
                            <p style={{
                                color: '#64748b',
                                fontSize: '13px',
                                marginBottom: '8px'
                            }}>
                                ¿Tienes un negocio y quieres utilizar el sistema?
                            </p>

                            <button
                                type="button"
                                onClick={onIrRegistro}
                                style={{
                                    background: 'none',
                                    border: 'none',
                                    color: '#2563eb',
                                    fontWeight: '700',
                                    cursor: 'pointer',
                                    fontSize: '14px'
                                }}
                            >
                                Registrar mi negocio
                            </button>
                        </div>
                    )}

                </div>

            </div>

        </div>
    );
}
