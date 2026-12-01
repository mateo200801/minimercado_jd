import { useState } from 'react';
import './Acceso.css';

export function CampoContrasena({ id, value, onChange, label = 'Contraseña', nuevo = false }) {
    const [visible, setVisible] = useState(false);
    const nombreControl = label === 'Confirmar contraseña' ? 'confirmación de contraseña' : 'contraseña';

    return (
        <div className="jd-access-field">
            <label htmlFor={id}>{label}</label>
            <div className="jd-access-password">
                <input id={id} name={id} type={visible ? 'text' : 'password'} value={value}
                    onChange={onChange} autoComplete={nuevo ? 'new-password' : 'current-password'} autoCapitalize="none"
                    spellCheck={false} minLength={nuevo ? 12 : undefined} maxLength={nuevo ? 72 : undefined} required />
                <button type="button" aria-controls={id} aria-label={`${visible ? 'Ocultar' : 'Mostrar'} ${nombreControl}`} onClick={() => setVisible(current => !current)}>
                    {visible ? 'Ocultar' : 'Mostrar'}
                </button>
            </div>
        </div>
    );
}

export default function Acceso({ plataforma = false, registro = false, success, error, busy, onSubmit, children, footer }) {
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
                        <h1>{plataforma ? 'Administración de plataforma' : registro ? 'Registra tu negocio' : 'Inicia sesión en tu negocio'}</h1>
                        <p>{plataforma ? 'Ingresa con tu cuenta de superadministrador.' : registro
                            ? 'Crea la cuenta de propietario para solicitar la activación.' : 'Ingresa el identificador de tu negocio y tus credenciales.'}</p>
                    </header>
                    {success || <form className="jd-access-form" onSubmit={onSubmit} aria-busy={busy}>
                        {error && <p className="jd-access-error" role="alert">{error}</p>}
                        {children}
                        <button className="jd-access-submit" type="submit" disabled={busy}>
                            <span>{registro ? (busy ? 'Registrando…' : 'Registrar negocio') : (busy ? 'Ingresando…' : 'Iniciar sesión')}</span>
                            {!busy && <span aria-hidden="true">→</span>}
                        </button>
                    </form>}
                    {footer && <footer className="jd-access-footer">{footer}</footer>}
                </div>
            </div>
        </main>
    );
}
