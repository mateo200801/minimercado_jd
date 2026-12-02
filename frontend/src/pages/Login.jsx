import { useRef, useState } from 'react';
import Acceso, { CampoContrasena } from '../components/Acceso';
import API_URL from '../config/api';
import { prepararSesionNegocio } from '../utils/sesionAcceso';

const CLAVE_NEGOCIO_RECORDADO = 'jd_acceso_negocio_recordado';

function leerNegocioRecordado() {
    try {
        const acceso = JSON.parse(localStorage.getItem(CLAVE_NEGOCIO_RECORDADO));
        if (typeof acceso?.slug === 'string' && acceso.slug && typeof acceso.usuario === 'string' && acceso.usuario) {
            return acceso;
        }
    } catch { /* El navegador puede bloquear el almacenamiento. */ }
    return null;
}

function guardarNegocioRecordado(acceso) {
    try {
        if (acceso) localStorage.setItem(CLAVE_NEGOCIO_RECORDADO, JSON.stringify(acceso));
        else localStorage.removeItem(CLAVE_NEGOCIO_RECORDADO);
    } catch { /* El acceso funciona aunque el almacenamiento esté bloqueado. */ }
}

export default function Login({ onLogin, onIrRegistro, onRecuperar }) {
    const [error, setError] = useState('');
    const [cargando, setCargando] = useState(false);
    const [negocioRecordado, setNegocioRecordado] = useState(leerNegocioRecordado);
    const [recordar, setRecordar] = useState(Boolean(negocioRecordado));
    const identificador = useRef(null);

    const completarIdentificador = event => {
        if (!negocioRecordado || !['username', 'password'].includes(event.target.name)) return;
        const { elements } = event.currentTarget;
        const usuario = elements.namedItem('username').value.trim().toLowerCase();
        const campo = identificador.current;
        if (campo && !campo.value && usuario === negocioRecordado.usuario && elements.namedItem('password').value) {
            campo.value = negocioRecordado.slug;
        }
    };

    const handleSubmit = async event => {
        event.preventDefault();
        if (cargando) return;
        const datos = new FormData(event.currentTarget);
        const slug = String(datos.get('jd-business-code') || '').trim();
        const usuario = String(datos.get('username') || '').trim();
        const contrasena = String(datos.get('password') || '');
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
            if (recordar) guardarNegocioRecordado({ slug: negocio.slug, usuario: usuario.toLowerCase() });
            onLogin(sesion);
        } catch {
            setError('No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.');
        } finally {
            setCargando(false);
        }
    };

    return (
        <Acceso error={error} busy={cargando} onSubmit={handleSubmit} onInput={completarIdentificador} footer={<>
            {onIrRegistro && <button className="jd-access-link" type="button" onClick={onIrRegistro}>Registrar mi negocio</button>}
            <a href="/plataforma">Acceso de plataforma</a>
        </>}>
            <div className="jd-access-field">
                <label htmlFor="slug">Identificador del negocio</label>
                <input ref={identificador} id="slug" name="jd-business-code" readOnly
                    placeholder="Ej. minimercado-jd" autoComplete="off" autoCapitalize="none" spellCheck={false}
                    maxLength={100} required />
                {negocioRecordado && <button type="button" className="jd-access-link jd-access-negocio-recordado"
                    onClick={() => { identificador.current.value = negocioRecordado.slug; }}>
                    Usar {negocioRecordado.slug}
                </button>}
            </div>
            <div className="jd-access-field">
                <label htmlFor="usuario">Nombre de usuario</label>
                <input id="usuario" name="username" readOnly
                    placeholder="Escribe tu usuario" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={50} required />
            </div>
            <CampoContrasena id="password" />
            <label className="jd-access-recordar">
                <input type="checkbox" checked={recordar} disabled={cargando} onChange={event => {
                    setRecordar(event.target.checked);
                    if (!event.target.checked) {
                        guardarNegocioRecordado(null);
                        setNegocioRecordado(null);
                    }
                }} />
                Recordar el identificador del negocio en este dispositivo
            </label>
            <button type="button" className="jd-access-link" disabled={cargando} onClick={onRecuperar}>Olvidé mi contraseña</button>
        </Acceso>
    );
}
