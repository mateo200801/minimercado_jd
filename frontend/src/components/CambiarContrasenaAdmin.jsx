import { useState } from 'react';
import API_URL, { apiFetch } from '../config/api';

export default function CambiarContrasenaAdmin({ token, onCerrar, onCambiada }) {
    const [error, setError] = useState('');
    const [ocupado, setOcupado] = useState(false);
    const [cambiada, setCambiada] = useState(false);
    const cerrar = cambiada ? onCambiada : onCerrar;

    async function confirmar(event) {
        event.preventDefault();
        if (ocupado) return;
        const datos = new FormData(event.currentTarget);
        const actual = String(datos.get('actual'));
        const nueva = String(datos.get('nueva'));
        if (nueva !== datos.get('confirmacion')) {
            setError('Las contraseñas no coinciden.');
            return;
        }
        setOcupado(true);
        setError('');
        try {
            const response = await apiFetch(API_URL + '/api/auth/cambiar-contrasena-admin', {
                method: 'POST',
                headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
                body: JSON.stringify({ actual, nueva })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.success) {
                setError(data.message || 'No se pudo cambiar la contraseña.');
                return;
            }
            setCambiada(true);
        } catch {
            setError('No se pudo conectar con el servidor. Inténtalo de nuevo.');
        } finally {
            setOcupado(false);
        }
    }

    return (
        <dialog className="jd-recovery-dialog jd-password-dialog" aria-labelledby="jd-cambio-titulo"
            ref={node => { if (node && !node.open) node.showModal(); }}
            onCancel={event => { event.preventDefault(); if (!ocupado) cerrar(); }}>
            <h2 id="jd-cambio-titulo">Cambiar mi contraseña</h2>
            {cambiada ? <>
                <p role="status">Contraseña actualizada. Vuelve a iniciar sesión con la nueva.</p>
                <div className="jd-recovery-actions">
                    <button type="button" onClick={onCambiada}>Volver a iniciar sesión</button>
                </div>
            </> : <form className="jd-access-form" onSubmit={confirmar} aria-busy={ocupado}>
                {error && <p className="jd-access-error" role="alert">{error}</p>}
                <div className="jd-access-field">
                    <label htmlFor="jd-clave-actual">Contraseña actual</label>
                    <input id="jd-clave-actual" name="actual" type="password" autoComplete="current-password" maxLength={72} required />
                </div>
                <div className="jd-access-field">
                    <label htmlFor="jd-clave-nueva">Nueva contraseña</label>
                    <input id="jd-clave-nueva" name="nueva" type="password" autoComplete="new-password" minLength={6} maxLength={72} required />
                    <small>Mínimo 6 caracteres.</small>
                </div>
                <div className="jd-access-field">
                    <label htmlFor="jd-clave-confirmar">Confirmar contraseña</label>
                    <input id="jd-clave-confirmar" name="confirmacion" type="password" autoComplete="new-password" minLength={6} maxLength={72} required />
                </div>
                <div className="jd-recovery-actions">
                    <button type="button" onClick={onCerrar} disabled={ocupado}>Cancelar</button>
                    <button type="submit" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar contraseña'}</button>
                </div>
            </form>}
        </dialog>
    );
}
