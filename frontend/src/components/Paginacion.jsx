const formatoCantidad = new Intl.NumberFormat('es-CO', { useGrouping: 'always' });

export default function Paginacion({ datos, etiqueta, onPagina, cargando }) {
    if (!datos) return null;
    const { pagina, limite, total } = datos;
    const desde = total ? (pagina - 1) * limite + 1 : 0;
    const hasta = Math.min(pagina * limite, total);
    return (
        <nav className="jd-paginacion" aria-label={`Paginación de ${etiqueta}`}>
            <span aria-live="polite">
                {cargando ? 'Cargando…' : `Mostrando ${formatoCantidad.format(desde)}–${formatoCantidad.format(hasta)} de ${formatoCantidad.format(total)} ${etiqueta}`}
            </span>
            {total > limite && <div>
                <button type="button" disabled={cargando || pagina <= 1} onClick={() => onPagina(pagina - 1)}>Anterior</button>
                <button type="button" disabled={cargando || hasta >= total} onClick={() => onPagina(pagina + 1)}>Siguiente</button>
            </div>}
        </nav>
    );
}
