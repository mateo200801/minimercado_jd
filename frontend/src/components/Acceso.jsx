import { useEffect, useRef, useState } from 'react';
import { limpiarAlmacenamientoDeAcceso } from '../utils/sesionAcceso';
import './Acceso.css';

export function CampoContrasena({ id, value, onChange, label = 'Contraseña', nuevo = false, acceso = false }) {
    const [visible, setVisible] = useState(false);
    const nombreControl = label === 'Confirmar contraseña' ? 'confirmación de contraseña' : 'contraseña';

    return (
        <div className="jd-access-field">
            <label htmlFor={id}>{label}</label>
            <div className="jd-access-password">
                <input id={id} name={nuevo ? id : acceso ? 'jd-login-key' : 'password'} type={visible ? 'text' : 'password'} value={value}
                    readOnly={!nuevo} placeholder={nuevo ? undefined : 'Escribe tu contraseña'}
                    onChange={onChange} autoComplete={nuevo || acceso ? 'new-password' : 'current-password'} autoCapitalize="none"
                    spellCheck={false} minLength={nuevo ? 6 : undefined} maxLength={nuevo ? 72 : undefined} required />
                <button type="button" aria-controls={id} aria-label={`${visible ? 'Ocultar' : 'Mostrar'} ${nombreControl}`} onClick={() => setVisible(current => !current)}>
                    {visible ? 'Ocultar' : 'Mostrar'}
                </button>
            </div>
            {nuevo && label !== 'Confirmar contraseña' && <small>Mínimo 6 caracteres.</small>}
        </div>
    );
}

export default function Acceso({ plataforma = false, registro = false, recuperacion = false, success, error, busy, onSubmit, onInput, children, footer }) {
    const formRef = useRef(null);
    const login = !registro && !recuperacion;
    const titulo = recuperacion ? 'Recuperar contraseña de vendedor'
        : plataforma ? 'Administración de plataforma' : registro ? 'Registra tu negocio' : 'Inicia sesión en tu negocio';
    const accion = recuperacion ? 'Actualizar contraseña' : registro ? 'Registrar negocio' : 'Iniciar sesión';

    useEffect(() => {
        if (!login) return;

        const limpiar = () => {
            for (const input of formRef.current?.querySelectorAll('input') || []) {
                input.value = '';
                input.readOnly = input !== document.activeElement && input.autocomplete !== 'username';
            }
            limpiarAlmacenamientoDeAcceso();
        };
        const alRestaurarPagina = event => { if (event.persisted) limpiar(); };
        limpiar();
        window.addEventListener('pageshow', alRestaurarPagina);
        return () => window.removeEventListener('pageshow', alRestaurarPagina);
    }, [login]);

    function permitirEscritura(event) {
        const input = event.target;
        if (!(input instanceof HTMLInputElement)) return;
        input.readOnly = false;

        if (input.autocomplete === 'username' || input.autocomplete === 'current-password') {
            const credenciales = formRef.current.querySelectorAll('input[autocomplete="username"], input[autocomplete="current-password"]');
            for (const campo of credenciales) campo.readOnly = false;
        }
    }

    return (
        <main className="jd-access">
            <aside className="jd-access-intro">
                <div className="jd-access-brand"><span className="jd-access-mark" aria-hidden="true">JD</span> Minimercado JD</div>
                <div className="jd-access-visual" aria-hidden="true"><i /><i /><i /></div>
                <div className="jd-access-intro-copy">
                    <p>{plataforma ? 'Administración de negocios' : 'Tu operación, en un solo lugar'}</p>
                    <span>{plataforma
                        ? 'Revisa solicitudes y administra el acceso de cada negocio.'
                        : 'Vende, controla existencias y revisa tu caja desde cualquier pantalla.'}</span>
                </div>
            </aside>
            <div className="jd-access-main">
                <div className="jd-access-card">
                    {plataforma && <a className="jd-access-back" href="/"><span aria-hidden="true">←</span> Acceso de negocios</a>}
                    <header className="jd-access-heading">
                        <h1>{titulo}</h1>
                        <p>{recuperacion ? 'Pide un código temporal al administrador de tu negocio. Tu contraseña solo cambia al confirmar aquí.'
                            : plataforma ? 'Ingresa con tu cuenta de superadministrador.' : registro
                            ? 'Crea la cuenta de propietario para solicitar la activación.' : 'Ingresa el identificador de tu negocio y tus credenciales.'}</p>
                    </header>
                    {success || <form ref={formRef} className="jd-access-form" onSubmit={onSubmit} onInput={onInput} aria-busy={busy}
                        autoComplete={login ? 'on' : undefined}
                        onPointerDown={login ? permitirEscritura : undefined}
                        onFocus={login ? permitirEscritura : undefined}>
                        {error && <p className="jd-access-error" role="alert">{error}</p>}
                        {children}
                        <button className="jd-access-submit" type="submit" disabled={busy}>
                            <span>{busy ? (login ? 'Ingresando…' : 'Guardando…') : accion}</span>
                            {!busy && <span aria-hidden="true">→</span>}
                        </button>
                    </form>}
                    {footer && <footer className="jd-access-footer">{footer}</footer>}
                </div>
            </div>
        </main>
    );
}
