
export const formatoMoneda = (valor) => {
    const numero = Number(valor ?? 0);

    return `$${new Intl.NumberFormat('es-CO', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    }).format(Number.isFinite(numero) ? numero : 0)}`;
};
