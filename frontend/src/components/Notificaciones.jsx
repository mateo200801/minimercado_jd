import { useEffect } from 'react';
import './Notificaciones.css';

export default function Notificaciones({ mensaje, tipo = 'exito', onCerrar }) {
    useEffect(() => {
        if (!mensaje) return;

        const temporizador = setTimeout(() => {
            onCerrar?.();
        }, 3500);

        return () => clearTimeout(temporizador);
    }, [mensaje, onCerrar]);

    if (!mensaje) return null;

    const configuracion = {
        exito: {
            icono: '✓',
            titulo: '¡Operación exitosa!',
            color: 'exito'
        },
        error: {
            icono: '✕',
            titulo: 'Ha ocurrido un error',
            color: 'error'
        },
        advertencia: {
            icono: '!',
            titulo: 'Atención',
            color: 'advertencia'
        },
        informacion: {
            icono: 'i',
            titulo: 'Información',
            color: 'informacion'
        }
    };

    const actual = configuracion[tipo] || configuracion.informacion;

    return (
        <div className={`notificacion notificacion-${actual.color}`}>
            <div className="notificacion-icono">
                {actual.icono}
            </div>

            <div className="notificacion-contenido">
                <strong>{actual.titulo}</strong>
                <span>{mensaje}</span>
            </div>

            <button
                type="button"
                className="notificacion-cerrar"
                onClick={onCerrar}
                aria-label="Cerrar notificación"
            >
                ×
            </button>
        </div>
    );
}