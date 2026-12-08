export function nombreNegocioVisible(negocio = {}) {
    const nombre = String(negocio.nombre || 'Mi negocio');
    const sede = String(negocio.sede || 'Principal');
    return `${nombre} — ${sede}`;
}
