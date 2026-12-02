import { useState } from 'react';
import Acceso, { CampoContrasena } from '../components/Acceso';
import API_URL from '../config/api';

export default function RecuperarVendedor({ onVolverLogin }) {
    const [contrasena, setContrasena] = useState('');
    const [confirmacion, setConfirmacion] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [listo, setListo] = useState(false);

    async function recuperar(event) {
        event.preventDefault();
        if (busy) return;
        setError('');
        if (contrasena !== confirmacion) {
            setError('Las contraseñas no coinciden.');
            return;
        }
        const form = new FormData(event.currentTarget);
        const slug = String(form.get('negocio')).trim();
        const usuario = String(form.get('vendedor')).trim();
        const codigo = String(form.get('codigo')).replace(/[\s-]/g, '').toUpperCase();
        setBusy(true);
        try {
            const response = await fetch(API_URL + '/api/auth/recuperar-vendedor', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ slug, usuario, codigo, contrasena })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.success) {
                setError(data.message || 'No se pudo actualizar la contraseña. Inténtalo de nuevo.');
                return;
            }
            setContrasena('');
            setConfirmacion('');
            setListo(true);
        } catch {
            setError('No se pudo conectar con el servidor. Inténtalo de nuevo.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <Acceso recuperacion busy={busy} error={error} onSubmit={recuperar}
            success={listo && <p className="jd-access-confirmacion" role="status">Contraseña actualizada. Ya puedes iniciar sesión.</p>}
            footer={<button type="button" className="jd-access-link" onClick={onVolverLogin} disabled={busy}>Volver al inicio de sesión</button>}>
            <div className="jd-access-field">
                <label htmlFor="recuperacion-negocio">Identificador del negocio</label>
                <input id="recuperacion-negocio" name="negocio" placeholder="Ej. minimercado-jd" maxLength={100}
                    autoComplete="off" autoCapitalize="none" spellCheck={false} required />
            </div>
            <div className="jd-access-field">
                <label htmlFor="recuperacion-usuario">Usuario del vendedor</label>
                <input id="recuperacion-usuario" name="vendedor" maxLength={50}
                    autoComplete="off" autoCapitalize="none" spellCheck={false} required />
            </div>
            <div className="jd-access-field">
                <label htmlFor="recuperacion-codigo">Código temporal</label>
                <input id="recuperacion-codigo" name="codigo" maxLength={64} placeholder="ABCD-EFGH"
                    autoComplete="off" autoCapitalize="characters" spellCheck={false} required />
            </div>
            <CampoContrasena id="recuperacion-clave" label="Nueva contraseña" nuevo value={contrasena}
                onChange={event => setContrasena(event.target.value)} />
            <CampoContrasena id="recuperacion-confirmar" label="Confirmar contraseña" nuevo value={confirmacion}
                onChange={event => setConfirmacion(event.target.value)} />
        </Acceso>
    );
}
