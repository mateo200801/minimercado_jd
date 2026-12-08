export function prepararSesionNegocio({ token, negocio, usuario }) {
    return {
        token,
        negocio: { id_negocio: negocio.id_negocio, nombre: negocio.nombre,
            sede: negocio.sede || 'Principal', slug: negocio.slug },
        usuario: {
            id_usuario: usuario.id_usuario ?? usuario.id,
            id_negocio: usuario.id_negocio ?? negocio.id_negocio,
            nombre: usuario.nombre,
            id_rol: usuario.id_rol,
            rol: Number(usuario.id_rol) === 1 ? 'ADMIN' : usuario.rol || 'CAJERO',
            permisos: Array.isArray(usuario.permisos) ? usuario.permisos : []
        }
    };
}

export function limpiarAlmacenamientoDeAcceso() {
    try {
        sessionStorage.removeItem('sesion_pos');
    } catch { /* El navegador puede bloquear el almacenamiento. */ }

    try {
        const guardada = localStorage.getItem('sesion_pos');
        if (!guardada) return;

        let sesion;
        try {
            sesion = JSON.parse(guardada);
        } catch {
            localStorage.removeItem('sesion_pos');
            return;
        }
        if (typeof sesion?.token !== 'string' || !sesion.token || !sesion.usuario || !sesion.negocio) {
            localStorage.removeItem('sesion_pos');
            return;
        }
        const depurada = JSON.stringify(prepararSesionNegocio(sesion));
        if (depurada !== guardada) localStorage.setItem('sesion_pos', depurada);
    } catch { /* El navegador puede bloquear el almacenamiento. */ }
}
