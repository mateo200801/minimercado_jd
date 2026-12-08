import { useEffect, useState } from 'react';
import Acceso, { CampoContrasena } from '../components/Acceso';
import Notificaciones from '../components/Notificaciones';
import API_URL from '../config/api';
import { nombreNegocioVisible } from '../utils/nombreNegocio';
import './Plataforma.css';

const states = ['Pendiente', 'Activo', 'Suspendido'];
const stateStyle = { Pendiente: 'pending', Activo: 'active', Suspendido: 'suspended' };
const actions = { Activo: 'Suspender', Suspendido: 'Reactivar', Pendiente: 'Activar' };
const pageSize = 25;
const numberFormat = new Intl.NumberFormat('es-CO');
const dateFormat = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeZone: 'America/Bogota' });

async function request(path, { token, body, method, signal } = {}) {
    let response;
    try {
        response = await fetch(`${API_URL}/api/plataforma${path}`, {
            method, signal,
            headers: {
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...(body ? { 'Content-Type': 'application/json' } : {})
            },
            body: body ? JSON.stringify(body) : undefined
        });
    } catch {
        throw new Error('No se pudo conectar con la plataforma. Revisa tu conexión e inténtalo de nuevo.');
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
        throw Object.assign(new Error(data.message || 'La solicitud no se pudo completar.'), { status: response.status });
    }
    return data;
}

function Estado({ value }) {
    return <span className={`plataforma-estado ${stateStyle[value] || 'active'}`}>{value}</span>;
}

function Negocio({ business, onSelect }) {
    const date = business.fecha_registro ? new Date(business.fecha_registro) : null;

    return (
        <article className="plataforma-negocio">
            <div className="plataforma-negocio-titulo">
                <h3>{nombreNegocioVisible(business)}</h3>
                <Estado value={business.estado} />
            </div>
            <dl>
                <div><dt>Sede</dt><dd>{business.sede || 'Principal'}</dd></div>
                <div><dt>Identificador</dt><dd>{business.slug}</dd></div>
                <div><dt>Propietario</dt><dd>{business.propietario || 'Sin propietario registrado'}</dd></div>
                <div><dt>Usuarios</dt><dd>{numberFormat.format(business.usuarios)}</dd></div>
                <div><dt>Registro</dt><dd>{date && Number.isFinite(date.valueOf()) ? dateFormat.format(date) : 'Sin fecha disponible'}</dd></div>
            </dl>
            <div className="plataforma-negocio-acciones">
                <button type="button" className="plataforma-boton plataforma-secundario"
                    onClick={() => onSelect(business)}>{actions[business.estado]}</button>
                {business.estado === 'Suspendido' && (
                    <button type="button" className="plataforma-boton plataforma-peligro"
                        onClick={() => onSelect({ ...business, eliminar: true })}>Eliminar negocio</button>
                )}
            </div>
        </article>
    );
}

export default function Plataforma() {
    const [session, setSession] = useState(null);
    const [loginError, setLoginError] = useState('');
    const [notice, setNotice] = useState(null);
    const [busy, setBusy] = useState(false);
    const [list, setList] = useState(null);
    const [summary, setSummary] = useState(null);
    const [search, setSearch] = useState('');
    const [query, setQuery] = useState('');
    const [status, setStatus] = useState('');
    const [page, setPage] = useState(1);
    const [refresh, setRefresh] = useState(0);
    const [selected, setSelected] = useState(null);
    const [resultKey, setResultKey] = useState('');
    const [loadError, setLoadError] = useState('');

    const token = session?.token;
    const key = JSON.stringify([query, status, page, refresh]);
    const loading = resultKey !== key;

    function clearSession(message = '') {
        setSession(null);
        setList(null);
        setSummary(null);
        setSelected(null);
        setNotice(null);
        setLoginError(message);
        setSearch('');
        setQuery('');
        setStatus('');
        setPage(1);
        setResultKey('');
        setLoadError('');
    }

    useEffect(() => {
        if (!token) return;
        const controller = new AbortController();
        const params = new URLSearchParams({ q: query, pagina: String(page) });
        if (status) params.set('estado', status);
        const options = { token, signal: controller.signal };

        async function load() {
            try {
                const [business, platform] = await Promise.all([
                    request(`/negocios?${params}`, options), request('/resumen', options)
                ]);
                if (controller.signal.aborted) return;
                if (page > 1 && business.total <= (page - 1) * pageSize) {
                    setPage(Math.max(1, Math.ceil(business.total / pageSize)));
                    return;
                }
                setList(business);
                setSummary(platform);
                setLoadError('');
                setResultKey(key);
            } catch (error) {
                if (controller.signal.aborted) return;
                if (error.status === 401) {
                    clearSession('Tu sesión terminó. Inicia sesión de nuevo.');
                    return;
                }
                setLoadError(error.message);
                setResultKey(key);
            }
        }
        load();
        return () => controller.abort();
    }, [token, query, status, page, key]);

    async function login(event) {
        event.preventDefault();
        if (busy) return;
        const datos = new FormData(event.currentTarget);
        const usuario = String(datos.get('username') || '').trim();
        const contrasena = String(event.currentTarget.elements.namedItem('jd-login-key')?.value || '');
        if (!usuario || !contrasena) {
            setLoginError('Escribe tu usuario y contraseña.');
            return;
        }
        setBusy(true);
        setLoginError('');
        try {
            const data = await request('/login', { method: 'POST', body: { usuario, contrasena } });
            setSession({ token: data.token, usuario: data.usuario });
        } catch (error) {
            setLoginError(error.message);
        } finally {
            setBusy(false);
        }
    }

    async function changeStatus(event) {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        try {
            if (selected.eliminar) {
                await request(`/negocios/${selected.id_negocio}`, { token, method: 'DELETE' });
                setNotice({ message: 'Negocio retirado de la lista.', type: 'exito' });
            } else {
                await request(`/negocios/${selected.id_negocio}/estado`, {
                    token, method: 'PATCH',
                    body: { estado: selected.estado === 'Activo' ? 'Suspendido' : 'Activo', estadoAnterior: selected.estado }
                });
                setNotice({ message: 'Estado actualizado.', type: 'exito' });
            }
        } catch (error) {
            if (error.status === 401) clearSession('Tu sesión terminó. Inicia sesión de nuevo.');
            else setNotice({ message: error.message, type: 'error' });
        } finally {
            setSelected(null);
            setBusy(false);
            setRefresh(value => value + 1);
        }
    }

    if (!session) {
        return (
            <Acceso plataforma error={loginError} busy={busy} onSubmit={login}>
                <div className="jd-access-field">
                    <label htmlFor="plataforma-usuario">Usuario</label>
                    <input id="plataforma-usuario" name="username" placeholder="Escribe tu usuario" autoComplete="username"
                        autoCapitalize="none" spellCheck={false} maxLength={50} required />
                </div>
                <CampoContrasena id="plataforma-password" acceso />
            </Acceso>
        );
    }

    return (
        <main className="plataforma">
            {notice && <Notificaciones mensaje={notice.message} tipo={notice.type} onCerrar={() => setNotice(null)} />}
            <header className="plataforma-cabecera">
                <div className="plataforma-cabecera-interna">
                    <span className="jd-access-brand"><span className="jd-access-mark" aria-hidden="true">JD</span> Minimercado JD</span>
                    <div className="plataforma-cuenta">
                        <span>{session.usuario}</span>
                        <button type="button" className="plataforma-boton plataforma-secundario"
                            disabled={busy} onClick={() => clearSession()}>Cerrar sesión</button>
                    </div>
                </div>
            </header>
            <div className="plataforma-contenido">
                <section className="plataforma-encabezado">
                    <div><h1>Administración de plataforma</h1><p>Revisa solicitudes y administra el acceso de los negocios.</p></div>
                    {summary && <Estado value={summary.estado} />}
                </section>
                {summary && <section className="plataforma-resumen" aria-label="Resumen de plataforma">
                    {[['Negocios', summary.total], ['Usuarios', summary.usuarios], ['Activos', summary.porEstado.Activo],
                        ['Pendientes', summary.porEstado.Pendiente], ['Suspendidos', summary.porEstado.Suspendido]].map(([label, value]) =>
                        <article key={label}><span>{label}</span><strong>{numberFormat.format(value)}</strong></article>)}
                </section>}
                <section className="plataforma-tarjeta" aria-labelledby="plataforma-lista-titulo" aria-busy={loading}>
                    <div className="plataforma-tarjeta-titulo">
                        <h2 id="plataforma-lista-titulo">Negocios registrados</h2>
                        {list && !loading && !loadError && <span>{numberFormat.format(list.total)} en esta búsqueda</span>}
                    </div>
                    <form className="plataforma-filtros" onSubmit={event => {
                        event.preventDefault();
                        setPage(1);
                        setQuery(search.trim());
                        setRefresh(value => value + 1);
                    }}>
                        <label htmlFor="buscar-negocio">Nombre, sede o identificador
                            <input id="buscar-negocio" type="search" value={search} maxLength={150}
                                onChange={event => setSearch(event.target.value)} />
                        </label>
                        <label htmlFor="filtrar-estado">Estado
                            <select id="filtrar-estado" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
                                <option value="">Todos</option>{states.map(state => <option key={state}>{state}</option>)}
                            </select>
                        </label>
                        <button className="plataforma-boton">Buscar</button>
                        <button className="plataforma-boton plataforma-secundario" type="button"
                            onClick={() => setRefresh(value => value + 1)}>Actualizar</button>
                    </form>
                    {loading && <p className="plataforma-mensaje" role="status">Cargando negocios…</p>}
                    {!loading && loadError && <p className="plataforma-mensaje plataforma-error" role="alert">{loadError}</p>}
                    {!loading && !loadError && list?.negocios.length === 0 && <p className="plataforma-mensaje">No se encontraron negocios.</p>}
                    {!loading && !loadError && list?.negocios.length > 0 && <div className="plataforma-lista">
                        {list.negocios.map(business => <Negocio key={business.id_negocio} business={business} onSelect={setSelected} />)}
                    </div>}
                    {!loading && !loadError && list?.total > pageSize && <nav className="plataforma-paginacion" aria-label="Paginación de negocios">
                        <button className="plataforma-boton plataforma-secundario" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
                        <span>Página {page} de {Math.ceil(list.total / pageSize)}</span>
                        <button className="plataforma-boton plataforma-secundario" disabled={page * pageSize >= list.total} onClick={() => setPage(page + 1)}>Siguiente</button>
                    </nav>}
                </section>
            </div>
            {selected && <dialog className="plataforma-dialogo" ref={node => { if (node && !node.open) node.showModal(); }}
                onCancel={event => { event.preventDefault(); if (!busy) setSelected(null); }} aria-labelledby="confirmar-estado">
                <form onSubmit={changeStatus}>
                    <h2 id="confirmar-estado">{selected.eliminar ? 'Eliminar' : actions[selected.estado]} negocio</h2>
                    {selected.eliminar
                        ? <p><strong>{nombreNegocioVisible(selected)}</strong> desaparecerá del panel. Su historial se conservará y seguirá sin acceso.</p>
                        : <p>{selected.estado === 'Activo' ? 'Se cerrará el acceso a' : 'Se habilitará el acceso a'} <strong>{nombreNegocioVisible(selected)}</strong>.</p>}
                    <div className="plataforma-paginacion">
                        <button className="plataforma-boton plataforma-secundario" type="button" autoFocus disabled={busy}
                            onClick={() => setSelected(null)}>Cancelar</button>
                        <button className={`plataforma-boton ${selected.eliminar || selected.estado === 'Activo' ? 'plataforma-peligro' : ''}`}
                            disabled={busy}>{busy ? 'Guardando…' : selected.eliminar ? 'Eliminar' : 'Confirmar'}</button>
                    </div>
                </form>
            </dialog>}
        </main>
    );
}
