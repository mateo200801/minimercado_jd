const notFound = (_req, res) => {
    res.status(404).json({ success: false, message: 'Recurso no encontrado.' });
};

const errorHandler = (error, req, res, next) => {
    if (res.headersSent) return next(error);
    const candidate = Number(error.statusCode || error.status);
    const status = Number.isInteger(candidate) && candidate >= 400 && candidate <= 599 ? candidate : 500;
    if (status >= 500) console.error('[API]', { method: req.method, code: error.code || error.name });
    const message = status >= 500 ? 'Error interno del servidor.'
        : error.type === 'entity.parse.failed' ? 'El cuerpo JSON no es válido.'
        : status === 413 ? 'El cuerpo de la solicitud excede el límite.'
        : error.message || 'Solicitud inválida.';
    res.status(status).json({ success: false, message, error: { message } });
};

module.exports = { notFound, errorHandler };
