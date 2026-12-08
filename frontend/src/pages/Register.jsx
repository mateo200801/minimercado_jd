import { useState } from 'react';
import Acceso, { CampoContrasena } from '../components/Acceso';
import API_URL from '../config/api';
import { nombreNegocioVisible } from '../utils/nombreNegocio';

const campos = [
    { name: 'nombreNegocio', label: 'Nombre del negocio', minLength: 2, maxLength: 150, autoComplete: 'organization' },
    { name: 'sede', label: 'Sede, barrio o alias', minLength: 2, maxLength: 100, autoComplete: 'address-level2' },
    { name: 'nombrePropietario', label: 'Nombre del propietario', minLength: 2, maxLength: 100, autoComplete: 'name' },
    { name: 'usuario', label: 'Usuario de acceso', minLength: 3, maxLength: 50, autoComplete: 'username' }
];

export default function Register({ onVolverLogin }) {
    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [registration, setRegistration] = useState(null);

    async function submit(event) {
        event.preventDefault();
        if (busy) return;
        setError('');
        if (password !== confirmation) {
            setError('Las contraseñas no coinciden.');
            return;
        }
        if (new TextEncoder().encode(password).length > 72) {
            setError('La contraseña supera el límite de longitud. Usa una combinación más corta.');
            return;
        }
        const form = new FormData(event.currentTarget);
        const values = Object.fromEntries(campos.map(({ name }) => [name, String(form.get(name)).trim()]));
        if (!/^[a-zA-Z0-9_.-]{3,50}$/.test(values.usuario)) {
            setError('El usuario puede tener letras, números, puntos, guiones y guiones bajos.');
            return;
        }

        setBusy(true);
        try {
            const response = await fetch(`${API_URL}/api/auth/registro-negocio`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...values, contrasena: password })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.success || !data.negocio || !data.usuario) {
                setError(data.message || 'No se pudo registrar el negocio. Inténtalo más tarde.');
                return;
            }
            setRegistration(data);
            setPassword('');
            setConfirmation('');
        } catch {
            setError('No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.');
        } finally {
            setBusy(false);
        }
    }

    const success = registration && (
        <section className="jd-access-confirmacion" role="status">
            <h2>Solicitud recibida</h2>
            <p>Podrás acceder con este identificador y el usuario cuando activen tu negocio.</p>
            <dl>
                <dt>Negocio</dt><dd>{nombreNegocioVisible(registration.negocio)}</dd>
                <dt>Sede</dt><dd>{registration.negocio.sede || 'Principal'}</dd>
                <dt>Identificador</dt><dd>{registration.negocio.slug}</dd>
                <dt>Usuario</dt><dd>{registration.usuario.usuario}</dd>
                <dt>Estado</dt><dd>{registration.negocio.estado}</dd>
            </dl>
        </section>
    );

    return (
        <Acceso registro error={error} busy={busy} onSubmit={submit} success={success} footer={
            <button className="jd-access-link" type="button" onClick={onVolverLogin}>Volver al inicio de sesión</button>
        }>
            {campos.map(({ name, label, ...field }) => <div className="jd-access-field" key={name}>
                <label htmlFor={name}>{label}</label>
                <input id={name} name={name} {...field} autoCapitalize={name === 'usuario' ? 'none' : 'words'}
                    spellCheck={name !== 'usuario'} required />
            </div>)}
            <CampoContrasena id="registro-password" value={password} onChange={event => setPassword(event.target.value)} nuevo />
            <CampoContrasena id="registro-confirmacion" value={confirmation} onChange={event => setConfirmation(event.target.value)}
                label="Confirmar contraseña" nuevo />
        </Acceso>
    );
}
