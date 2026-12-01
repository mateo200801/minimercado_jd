import { useCallback, useState } from 'react';
import Acceso, { CampoContrasena } from '../components/Acceso';
import API_URL from '../config/api';
import { prepararSesionNegocio } from '../utils/sesionAcceso';

export default function Login({ onLogin, onIrRegistro }) {
    const [slug, setSlug] = useState('');
    const [usuario, setUsuario] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [cargando, setCargando] = useState(false);

    const limpiarCampos = useCallback(() => {
        setSlug('');
        setUsuario('');
        setPassword('');
        setError('');
    }, []);

    const handleSubmit = async event => {
        event.preventDefault();
        if (cargando) return;
        if (!slug.trim() || !usuario.trim() || !password) {
            setError('Escribe el identificador del negocio, el usuario y la contraseña.');
            return;
        }
        setError('');
        setCargando(true);
        try {
            const response = await fetch(`${API_URL}/api/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ slug: slug.trim(), usuario: usuario.trim(), contrasena: password })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.success) {
                setError(data.message || 'No se pudo iniciar sesión. Inténtalo más tarde.');
                return;
            }
            const { token, negocio, usuario: cuenta } = data;
            if (!token || !cuenta || !negocio) {
                setError('La respuesta de inicio de sesión está incompleta. Inténtalo de nuevo.');
                return;
            }
            const sesion = prepararSesionNegocio({ token, negocio, usuario: cuenta });
            localStorage.setItem('sesion_pos', JSON.stringify(sesion));
            onLogin(sesion);
        } catch {
            setError('No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.');
        } finally {
            setCargando(false);
        }
    };

    return (
        <Acceso error={error} busy={cargando} onSubmit={handleSubmit} onReset={limpiarCampos} footer={<>
            {onIrRegistro && <button className="jd-access-link" type="button" onClick={onIrRegistro}>Registrar mi negocio</button>}
            <a href="/plataforma">Acceso de plataforma</a>
        </>}>
            <div className="jd-access-field">
                <label htmlFor="slug">Identificador del negocio</label>
                <input id="slug" name="jd-business-code" readOnly value={slug} onChange={event => setSlug(event.target.value)}
                    placeholder="Ej. minimercado-jd" autoComplete="off" autoCapitalize="none" spellCheck={false}
                    maxLength={100} required />
            </div>
            <div className="jd-access-field">
                <label htmlFor="usuario">Nombre de usuario</label>
                <input id="usuario" name="jd-business-account" readOnly value={usuario} onChange={event => setUsuario(event.target.value)}
                    placeholder="Escribe tu usuario" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={50} required />
            </div>
            <CampoContrasena id="password" value={password} onChange={event => setPassword(event.target.value)} />
        </Acceso>
    );
}
