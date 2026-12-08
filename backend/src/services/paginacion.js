const TAMANO_PAGINA = 20;

function paginaValida(valor = '1') {
    const pagina = typeof valor === 'string' && /^[1-9]\d{0,6}$/.test(valor) ? Number(valor) : 0;
    return pagina;
}

function datosPagina(total, solicitada) {
    const cantidad = Number(total);
    const pagina = Math.min(solicitada, Math.max(1, Math.ceil(cantidad / TAMANO_PAGINA)));
    return { total: cantidad, pagina, limite: TAMANO_PAGINA, offset: (pagina - 1) * TAMANO_PAGINA };
}

module.exports = { paginaValida, datosPagina };
