import { useEffect, useState } from 'react';
import API_URL from '../config/api';
import Notificaciones from '../components/Notificaciones';
import './Plataforma.css';

const states = ['Pendiente', 'Activo', 'Suspendido'];
const dateFormat = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeZone: 'America/Bogota' });

async function request(path, { token, body, method, signal } = {}) {
    const response = await fetch(`${API_URL}/api/plataforma${path}`, {
        method, signal,
        headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(body ? { 'Content-Type': 'application/json' } : {})
        },
        body: body ? JSON.stringify(body) : undefined
    });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.message || 'La solicitud no se pudo completar.'), { status: response.status });
    return data;
}

export default function Plataforma() {
    const [session, setSession] = useState(null);
    const [credentials, setCredentials] = useState({ usuario: '', contrasena: '' });
    const [notice, setNotice] = useState(null);
    const [busy, setBusy] = useState(false);
    const [loading, setLoading] = useState(false);
    const [list, setList] = useState(null);
    const [summary, setSummary] = useState(null);
    const [search, setSearch] = useState('');
    const [query, setQuery] = useState('');
    const [status, setStatus] = useState('');
    const [page, setPage] = useState(1);
    const [refresh, setRefresh] = useState(0);
    const [selected, setSelected] = useState(null);

    const token = session?.token;
    function report(error) {
        if (error.status === 401 && token) setSession(null);
        setNotice({ message: error.message, type: 'error' });
    }

    useEffect(() => {
        if (!token) return;
        const controller = new AbortController();
        const params = new URLSearchParams({ q: query, pagina: String(page) });
        if (status) params.set('estado', status);
        const options = { token, signal: controller.signal };
        const load = async () => {
            setLoading(true);
            try {
                const [business, platform] = await Promise.all([
                    request(`/negocios?${params}`, options), request('/resumen', options)
                ]);
                if (controller.signal.aborted) return;
                if (page > 1 && business.total <= (page - 1) * 25) {
                    setPage(Math.max(1, Math.ceil(business.total / 25)));
                    return;
                }
                setList(business);
                setSummary(platform);
            } catch (error) {
                if (controller.signal.aborted) return;
                if (error.status === 401) setSession(null);
                setNotice({ message: error.message, type: 'error' });
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        };
        load();
        return () => controller.abort();
    }, [token, query, status, page, refresh]);

    async function login(event) {
        event.preventDefault();
        setBusy(true);
        setNotice(null);
        try {
            const data = await request('/login', { method: 'POST', body: credentials });
            setCredentials({ usuario: '', contrasena: '' });
            setSession(data);
        } catch (error) {
            report(error);
        } finally {
            setBusy(false);
        }
    }

    async function changeStatus(event) {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        try {
            await request(`/negocios/${selected.id_negocio}/estado`, {
                token, method: 'PATCH',
                body: { estado: selected.estado === 'Activo' ? 'Suspendido' : 'Activo', estadoAnterior: selected.estado }
            });
            setNotice({ message: 'Estado actualizado.', type: 'exito' });
        } catch (error) {
            report(error);
        } finally {
            setSelected(null);
            setBusy(false);
            setRefresh(value => value + 1);
        }
    }

    return (
        <main className={session ? 'plataforma' : 'plataforma plataforma-acceso'}>
            {notice && <Notificaciones mensaje={notice.message} tipo={notice.type} onCerrar={() => setNotice(null)} />}
            {!session ? (
                <form className="plataforma-tarjeta" onSubmit={login}>
                    <a href="/">Volver al acceso de negocios</a>
                    <h1>Administración de plataforma</h1>
                    <label>Usuario<input autoComplete="username" maxLength={50} required value={credentials.usuario}
                        onChange={event => setCredentials({ ...credentials, usuario: event.target.value })} /></label>
                    <label>Contraseña<input type="password" autoComplete="current-password" maxLength={72} required value={credentials.contrasena}
                        onChange={event => setCredentials({ ...credentials, contrasena: event.target.value })} /></label>
                    <button disabled={busy}>{busy ? 'Ingresando…' : 'Iniciar sesión'}</button>
                </form>
            ) : (
                <>
                    <header>
                        <div><h1>Administración de plataforma</h1><p>Minimercado JD · {session.usuario}</p></div>
                        <button onClick={() => { setSession(null); setList(null); setSummary(null); setSelected(null); }}>Cerrar sesión</button>
                    </header>
                    {summary && <section className="plataforma-resumen" aria-label="Resumen de plataforma">
                        {[['Estado', summary.estado], ['Negocios', summary.total], ['Usuarios', summary.usuarios],
                            ...states.map(state => [state, summary.porEstado[state]])].map(([label, value]) =>
                            <article key={label}><span>{label}</span><strong>{value}</strong></article>)}
                    </section>}
                    <section className="plataforma-tarjeta">
                        <h2>Negocios registrados</h2>
                        <form className="plataforma-filtros" onSubmit={event => { event.preventDefault(); setPage(1); setQuery(search.trim()); }}>
                            <label>Nombre o identificador<input value={search} maxLength={150} onChange={event => setSearch(event.target.value)} /></label>
                            <label>Estado<select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
                                <option value="">Todos</option>{states.map(state => <option key={state}>{state}</option>)}
                            </select></label>
                            <button>Buscar</button>
                            <button type="button" onClick={() => setRefresh(value => value + 1)}>Actualizar</button>
                        </form>
                        {loading && <p role="status">Cargando negocios…</p>}
                        {!loading && list?.negocios.length === 0 && <p>No se encontraron negocios.</p>}
                        {!loading && list?.negocios.length > 0 && <div className="plataforma-lista">
                            {list.negocios.map(business => <article key={business.id_negocio}>
                                <h3>{business.nombre}</h3>
                                <dl><dt>Identificador</dt><dd>{business.id_negocio} · {business.slug}</dd>
                                    <dt>Propietario</dt><dd>{business.propietario || 'Sin propietario registrado'}</dd>
                                    <dt>Registro</dt><dd>{dateFormat.format(new Date(business.fecha_registro))}</dd>
                                    <dt>Usuarios</dt><dd>{business.usuarios}</dd><dt>Estado</dt><dd>{business.estado}</dd></dl>
                                <button type="button" onClick={() => setSelected(business)}>
                                    {{ Activo: 'Suspender', Suspendido: 'Reactivar', Pendiente: 'Activar' }[business.estado]}
                                </button>
                            </article>)}
                        </div>}
                        {list?.total > 25 && <nav className="plataforma-paginacion" aria-label="Paginación de negocios">
                            <button disabled={loading || page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
                            <span>Página {page} de {Math.ceil(list.total / 25)}</span>
                            <button disabled={loading || page * 25 >= list.total} onClick={() => setPage(page + 1)}>Siguiente</button>
                        </nav>}
                    </section>
                    {selected && <dialog ref={node => { if (node && !node.open) node.showModal(); }} onCancel={event => {
                        event.preventDefault();
                        if (!busy) setSelected(null);
                    }} aria-labelledby="confirmar-estado">
                        <form onSubmit={changeStatus}>
                            <h2 id="confirmar-estado">Confirmar cambio de estado</h2>
                            <p>{selected.estado === 'Activo' ? 'Se cerrará el acceso a' : 'Se habilitará el acceso a'} <strong>{selected.nombre}</strong>.</p>
                            <div className="plataforma-paginacion">
                                <button type="button" autoFocus disabled={busy} onClick={() => setSelected(null)}>Cancelar</button>
                                <button disabled={busy}>{busy ? 'Guardando…' : 'Confirmar'}</button>
                            </div>
                        </form>
                    </dialog>}
                </>
            )}
        </main>
    );
}
