import { useRef, useState } from 'react';
import Acceso, { CampoContrasena } from '../components/Acceso';
import API_URL from '../config/api';
import { prepararSesionNegocio } from '../utils/sesionAcceso';

const CLAVE_NEGOCIO_RECORDADO = 'jd_acceso_negocio_recordado';

function esIdentificadorLegible(slug) {
    return typeof slug === 'string'
        && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
        && !/-[a-f0-9]{16}$/i.test(slug)
        && !/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(slug);
}

function leerNegociosPorUsuario() {
    try {
        const datos = JSON.parse(localStorage.getItem(CLAVE_NEGOCIO_RECORDADO));
        if (Array.isArray(datos)) return new Map(datos.filter(par =>
            Array.isArray(par) && typeof par[0] === 'string' && esIdentificadorLegible(par[1])));
        if (typeof datos?.slug === 'string' && typeof datos.usuario === 'string') {
            return esIdentificadorLegible(datos.slug) ? new Map([[datos.usuario, datos.slug]]) : new Map();
        }
    } catch { /* El navegador puede bloquear el almacenamiento. */ }
    return new Map();
}

function asociarNegocio(usuario, slug) {
    try {
        const negocios = leerNegociosPorUsuario();
        const anterior = negocios.get(usuario);
        // Si un mismo usuario existe en dos negocios, el gestor no permite distinguirlos.
        negocios.set(usuario, anterior === undefined || anterior === slug ? slug : null);
        localStorage.setItem(CLAVE_NEGOCIO_RECORDADO, JSON.stringify([...negocios]));
    } catch { /* El acceso funciona aunque el almacenamiento esté bloqueado. */ }
}

export default function Login({ onLogin, onIrRegistro, onRecuperar }) {
    const [error, setError] = useState('');
    const [cargando, setCargando] = useState(false);
    const identificadorAutocompletado = useRef('');

    const completarIdentificador = form => {
        const identificador = form.elements.namedItem('jd-business-code');
        const usuario = form.elements.namedItem('username');
        if (identificador.value && identificador.value !== identificadorAutocompletado.current) return;

        const slug = leerNegociosPorUsuario().get(usuario.value.trim().toLowerCase());
        if (identificadorAutocompletado.current && slug !== identificadorAutocompletado.current) {
            identificador.value = '';
            identificadorAutocompletado.current = '';
        }
        if (typeof slug === 'string' && slug) {
            identificador.value = slug;
            identificadorAutocompletado.current = slug;
        }
    };

    const alEditarAcceso = event => {
        if (event.target.name === 'jd-business-code') identificadorAutocompletado.current = '';
        if (event.target.name !== 'username' && event.target.name !== 'jd-login-key') return;
        completarIdentificador(event.currentTarget);
    };

    const handleSubmit = async event => {
        event.preventDefault();
        if (cargando) return;
        completarIdentificador(event.currentTarget);
        const datos = new FormData(event.currentTarget);
        const slug = String(datos.get('jd-business-code') || '').trim();
        const usuario = String(datos.get('username') || '').trim();
        const contrasena = String(event.currentTarget.elements.namedItem('jd-login-key')?.value || '');
        if (!slug || !usuario || !contrasena) {
            setError('Escribe el identificador del negocio, el usuario y la contraseña.');
            return;
        }
        setError('');
        setCargando(true);
        try {
            const response = await fetch(`${API_URL}/api/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ slug, usuario, contrasena })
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
            asociarNegocio(usuario.toLowerCase(), negocio.slug);
            onLogin(sesion);
        } catch {
            setError('No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.');
        } finally {
            setCargando(false);
        }
    };

    return (
        <Acceso error={error} busy={cargando} onSubmit={handleSubmit} onInput={alEditarAcceso} footer={<>
            {onIrRegistro && <button className="jd-access-link" type="button" onClick={onIrRegistro}>Registrar mi negocio</button>}
            <a href="/plataforma">Acceso de plataforma</a>
        </>}>
            <div className="jd-access-field">
                <label htmlFor="slug">Identificador del negocio</label>
                <input id="slug" name="jd-business-code" readOnly
                    placeholder="Ej. minimercado-jd" autoComplete="off" autoCapitalize="none" spellCheck={false}
                    maxLength={100} required />
            </div>
            <div className="jd-access-field">
                <label htmlFor="usuario">Nombre de usuario</label>
                <input id="usuario" name="username"
                    placeholder="Escribe tu usuario" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={50} required />
            </div>
            <CampoContrasena id="password" acceso />
            <button type="button" className="jd-access-link" disabled={cargando} onClick={onRecuperar}>Olvidé mi contraseña</button>
        </Acceso>
    );
}
