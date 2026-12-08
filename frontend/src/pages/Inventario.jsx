
import API_URL, { apiFetch } from '../config/api';
import { useState, useEffect } from 'react';
import './Inventario.css';
import Paginacion from '../components/Paginacion';
import Notificaciones from '../components/Notificaciones';

const obtenerHeadersAuth = () => {
    const sesion = JSON.parse(
        localStorage.getItem('sesion_pos') || '{}'
    );

    return {
        Authorization: `Bearer ${sesion.token || ''}`
    };
};

export default function Inventario() {
    const sesion = JSON.parse(localStorage.getItem('sesion_pos')) || {
        usuario: { rol: 'CAJERO' }
    };

    const esAdmin = sesion.usuario.rol.toUpperCase() === 'ADMIN';

    const [productos, setProductos] = useState([]);
    const [pagina, setPagina] = useState(1);
    const [paginacion, setPaginacion] = useState(null);
    const [revision, setRevision] = useState(0);
    const [cargando, setCargando] = useState(false);
    const [categorias, setCategorias] = useState([]);
    const [nuevaCategoria, setNuevaCategoria] = useState('');
    const [guardandoCategoria, setGuardandoCategoria] = useState(false);
    const [busqueda, setBusqueda] = useState('');
    const [vistaModulo, setVistaModulo] = useState('catalogo');
    const [productoSelec, setProductoSelec] = useState(null);

    const [mensaje, setMensaje] = useState('');
    const [tipoNotificacion, setTipoNotificacion] = useState('exito');

    const [mostrarModalEliminar, setMostrarModalEliminar] = useState(false);
    const [idProductoEliminar, setIdProductoEliminar] = useState(null);

    const [form, setForm] = useState({
        codigo_barras: '',
        descripcion: '',
        id_categoria: 1,
        costo_unitario: '',
        precio_venta: '',
        stock_actual: '',
        stock_minimo: '',
        es_perecedero: 0
    });

    const mostrarNotificacion = (texto, tipo = 'exito') => {
        setMensaje(texto);
        setTipoNotificacion(tipo);
    };

    const cerrarNotificacion = () => {
        setMensaje('');
    };

    // Formato de dinero con separadores de miles
    const formatoDinero = (valor) => {
        return new Intl.NumberFormat('es-CO', {
            minimumFractionDigits: 0,
            maximumFractionDigits: 2
        }).format(Number(valor) || 0);
    };

    const cargarDatos = () => setRevision(actual => actual + 1);

    useEffect(() => {
        const controller = new AbortController();
        apiFetch(`${API_URL}/api/categorias`, { headers: obtenerHeadersAuth(), signal: controller.signal })
            .then(res => res.json())
            .then(data => { if (!controller.signal.aborted && data.success) setCategorias(data.categorias); })
            .catch(err => { if (!controller.signal.aborted) console.error(err); });
        return () => controller.abort();
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            setCargando(true);
            try {
                const params = new URLSearchParams({ pagina: String(pagina), q: busqueda.trim() });
                const res = await apiFetch(`${API_URL}/api/productos?${params}`, {
                    headers: obtenerHeadersAuth(), signal: controller.signal
                });
                const data = await res.json();
                if (controller.signal.aborted) return;
                if (!res.ok || !data.success) throw new Error(data.message || 'No se pudo cargar el inventario.');
                setProductos(data.productos);
                setPaginacion(data.paginacion);
            } catch (error) {
                if (!controller.signal.aborted) {
                    setMensaje(error.message);
                    setTipoNotificacion('error');
                    setProductos([]);
                    setPaginacion(null);
                }
            } finally {
                if (!controller.signal.aborted) setCargando(false);
            }
        }, 180);
        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [busqueda, pagina, revision]);

    // Valores iniciales del formulario
    const formularioVacio = {
        codigo_barras: '',
        descripcion: '',
        id_categoria: categorias.length > 0
            ? categorias[0].id_categoria
            : 1,
        costo_unitario: '',
        precio_venta: '',
        stock_actual: '',
        stock_minimo: '',
        es_perecedero: 0
    };

    const crearCategoria = async event => {
        event.preventDefault();
        setGuardandoCategoria(true);
        try {
            const response = await apiFetch(`${API_URL}/api/categorias`, {
                method: 'POST',
                headers: { ...obtenerHeadersAuth(), 'Content-Type': 'application/json' },
                body: JSON.stringify({ nombre: nuevaCategoria.trim() })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || 'No se pudo crear la categoría.');
            setCategorias(previous => [...previous, data.categoria]);
            setNuevaCategoria('');
            mostrarNotificacion('Categoría creada.');
        } catch (error) {
            mostrarNotificacion(error.message, 'error');
        } finally {
            setGuardandoCategoria(false);
        }
    };

    // Crear producto
    const guardarNuevo = async (e) => {
        e.preventDefault();

        try {
            const res = await apiFetch(`${API_URL}/api/productos`, {
                method: 'POST',
                headers: {
    'Content-Type': 'application/json',
    ...obtenerHeadersAuth()
},
                body: JSON.stringify(form)
            });

            const data = await res.json();

            if (data.success) {
                mostrarNotificacion('Producto creado con éxito', 'exito');
                setVistaModulo('catalogo');
                cargarDatos();
                window.dispatchEvent(new Event('inventario:actualizado'));
            } else {
                mostrarNotificacion(
                    data.message || 'Error al crear el producto',
                    'error'
                );
            }
        } catch {
            mostrarNotificacion(
                'Error de conexión con el servidor',
                'error'
            );
        }
    };

    // Actualizar producto, incluyendo sus existencias
    const guardarEdicion = async (e) => {
        e.preventDefault();

        const nuevoStock = Number(form.stock_actual);

        if (
            form.stock_actual === '' ||
            !Number.isInteger(nuevoStock) ||
            nuevoStock < 0
        ) {
            mostrarNotificacion(
                'El stock debe ser un número entero y no puede ser negativo.',
                'advertencia'
            );
            return;
        }

        try {
            const res = await apiFetch(
                `${API_URL}/api/productos/${productoSelec.id_producto}`,
                {
                    method: 'PUT',
                   headers: {
    'Content-Type': 'application/json',
    ...obtenerHeadersAuth()
},
                    body: JSON.stringify({
                        ...form,
                        stock_actual: nuevoStock,
                        stock_anterior: Number(productoSelec.stock_actual)
                    })
                }
            );

            const data = await res.json();

            if (data.success) {
                mostrarNotificacion(
                    'Producto y existencias actualizados con éxito',
                    'exito'
                );

                setVistaModulo('catalogo');
                setProductoSelec(null);
                cargarDatos();

                window.dispatchEvent(
                    new Event('inventario:actualizado')
                );
            } else {
                mostrarNotificacion(
                    data.message || 'Error al actualizar el producto',
                    'error'
                );
            }
        } catch {
            mostrarNotificacion(
                'Error de conexión con el servidor',
                'error'
            );
        }
    };

    // Abrir formulario de creación
    const abrirCrear = () => {
        setForm(formularioVacio);
        setProductoSelec(null);
        setVistaModulo('crear');
    };

    // Abrir formulario de edición
    const abrirEditar = (producto) => {
        setForm({
            codigo_barras: producto.codigo_barras ?? '',
            descripcion: producto.descripcion ?? '',
            id_categoria: producto.id_categoria,
            costo_unitario: producto.costo_unitario ?? '',
            precio_venta: producto.precio_venta ?? '',
            stock_actual: String(producto.stock_actual ?? 0),
            stock_minimo: String(producto.stock_minimo ?? 0),
            es_perecedero: Number(producto.es_perecedero) || 0
        });

        setProductoSelec(producto);
        setVistaModulo('editar');
    };

    // Mostrar confirmación para eliminar producto
    const eliminarProducto = (id) => {
        setIdProductoEliminar(id);
        setMostrarModalEliminar(true);
    };

    // Confirmar eliminación
    const confirmarEliminarProducto = async () => {
        try {
           const res = await apiFetch(
    `${API_URL}/api/productos/${idProductoEliminar}`,
    {
        method: 'DELETE',
        headers: obtenerHeadersAuth()
    }
);

            const data = await res.json();

            if (data.success) {
                mostrarNotificacion(data.message, 'exito');
                cargarDatos();

                window.dispatchEvent(
                    new Event('inventario:actualizado')
                );
            } else {
                mostrarNotificacion(
                    data.message || 'No se pudo eliminar el producto',
                    'error'
                );
            }
        } catch {
            mostrarNotificacion(
                'Error de conexión con el servidor',
                'error'
            );
        }

        setMostrarModalEliminar(false);
        setIdProductoEliminar(null);
    };

    // FORMULARIO DE CREACIÓN Y EDICIÓN
    if (
        (vistaModulo === 'crear' || vistaModulo === 'editar') &&
        esAdmin
    ) {
        return (
            <div className="inv-formulario-pagina">

                <Notificaciones
                    mensaje={mensaje}
                    tipo={tipoNotificacion}
                    onCerrar={cerrarNotificacion}
                />

                <button
                    className="inv-btn-volver"
                    onClick={() => {
                        setVistaModulo('catalogo');
                        setProductoSelec(null);
                    }}
                >
                    ⬅️ Volver al Catálogo
                </button>

                <div className="inv-formulario-tarjeta">

                    <h2>
                        {vistaModulo === 'crear'
                            ? '📦 Crear Nuevo Producto'
                            : '✏️ Editar Producto'}
                    </h2>

                    <form
                        className="inv-formulario"
                        onSubmit={
                            vistaModulo === 'crear'
                                ? guardarNuevo
                                : guardarEdicion
                        }
                    >

                        {/* Código de barras */}
                        <div className="inv-campo">
                            <label htmlFor="codigo_barras">
                                Código de barras
                            </label>

                            <input
                                id="codigo_barras"
                                type="text"
                                placeholder="Ingresa el código de barras"
                                value={form.codigo_barras}
                                onChange={e =>
                                    setForm({
                                        ...form,
                                        codigo_barras: e.target.value
                                    })
                                }
                                required
                            />
                        </div>

                        {/* Descripción */}
                        <div className="inv-campo">
                            <label htmlFor="descripcion">
                                Descripción / Nombre del producto
                            </label>

                            <input
                                id="descripcion"
                                type="text"
                                placeholder="Ingresa el nombre del producto"
                                value={form.descripcion}
                                onChange={e =>
                                    setForm({
                                        ...form,
                                        descripcion: e.target.value
                                    })
                                }
                                required
                            />
                        </div>

                        {/* Categoría */}
                        <div className="inv-campo">
                            <label htmlFor="id_categoria">
                                Categoría
                            </label>

                            <select
                                id="id_categoria"
                                value={form.id_categoria}
                                onChange={e =>
                                    setForm({
                                        ...form,
                                        id_categoria: parseInt(e.target.value)
                                    })
                                }
                                required
                            >
                                {categorias.map(cat => (
                                    <option
                                        key={cat.id_categoria}
                                        value={cat.id_categoria}
                                    >
                                        {cat.id_categoria} - {cat.nombre}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {/* Costos y precios */}
                        <div className="inv-fila-campos">

                            <div className="inv-campo">
                                <label htmlFor="costo_unitario">
                                    Costo unitario
                                </label>

                                <input
                                    id="costo_unitario"
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    placeholder="Ej. 2000"
                                    value={form.costo_unitario}
                                    onChange={e =>
                                        setForm({
                                            ...form,
                                            costo_unitario: e.target.value
                                        })
                                    }
                                    required
                                />
                            </div>

                            <div className="inv-campo">
                                <label htmlFor="precio_venta">
                                    Precio de venta
                                </label>

                                <input
                                    id="precio_venta"
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    placeholder="Ej. 2500"
                                    value={form.precio_venta}
                                    onChange={e =>
                                        setForm({
                                            ...form,
                                            precio_venta: e.target.value
                                        })
                                    }
                                    required
                                />
                            </div>

                        </div>

                        {/* Existencias */}
                        {vistaModulo === 'crear' ? (
                            <div className="inv-fila-campos">

                                <div className="inv-campo">
                                    <label htmlFor="stock_actual">
                                        Stock inicial
                                    </label>

                                    <input
                                        id="stock_actual"
                                        type="number"
                                        min="0"
                                        step="1"
                                        placeholder="Cantidad inicial"
                                        value={form.stock_actual}
                                        onChange={e =>
                                            setForm({
                                                ...form,
                                                stock_actual: e.target.value
                                            })
                                        }
                                        required
                                    />
                                </div>

                                <div className="inv-campo">
                                    <label htmlFor="stock_minimo">
                                        Stock mínimo
                                    </label>

                                    <input
                                        id="stock_minimo"
                                        type="number"
                                        min="0"
                                        step="1"
                                        placeholder="Cantidad mínima"
                                        value={form.stock_minimo}
                                        onChange={e =>
                                            setForm({
                                                ...form,
                                                stock_minimo: e.target.value
                                            })
                                        }
                                        required
                                    />
                                </div>

                            </div>
                        ) : (
                            <>
                                <div className="inv-stock-editor">
                                    <div>
                                        <strong>Control de existencias</strong>
                                        <p>
                                            Desde aquí puedes consultar y
                                            modificar las unidades disponibles.
                                        </p>
                                    </div>

                                    <div className="inv-stock-actual">
                                        <span>Stock actual registrado</span>
                                        <strong>
                                            {productoSelec?.stock_actual ?? 0} unidades
                                        </strong>
                                    </div>

                                    <div className="inv-campo">
                                        <label htmlFor="stock_actual">
                                            Nueva cantidad de stock
                                        </label>

                                        <input
                                            id="stock_actual"
                                            type="number"
                                            min="0"
                                            step="1"
                                            placeholder="Ingresa la nueva cantidad"
                                            value={form.stock_actual}
                                            onChange={e =>
                                                setForm({
                                                    ...form,
                                                    stock_actual: e.target.value
                                                })
                                            }
                                            required
                                        />

                                        <small>
                                            Puedes aumentar o disminuir las
                                            existencias. No se permiten valores
                                            negativos.
                                        </small>
                                    </div>
                                </div>

                                <div className="inv-campo">
                                    <label htmlFor="stock_minimo">
                                        Stock mínimo
                                    </label>

                                    <input
                                        id="stock_minimo"
                                        type="number"
                                        min="0"
                                        step="1"
                                        placeholder="Cantidad mínima"
                                        value={form.stock_minimo}
                                        onChange={e =>
                                            setForm({
                                                ...form,
                                                stock_minimo: e.target.value
                                            })
                                        }
                                        required
                                    />
                                </div>
                            </>
                        )}

                        {/* Producto perecedero */}
                        <div className="inv-perecedero">
                            <input
                                type="checkbox"
                                id="es_perecedero"
                                checked={Number(form.es_perecedero) === 1}
                                onChange={e =>
                                    setForm({
                                        ...form,
                                        es_perecedero: e.target.checked ? 1 : 0
                                    })
                                }
                            />

                            <label htmlFor="es_perecedero">
                                ¿Es un producto perecedero?
                            </label>
                        </div>

                        <button
                            type="submit"
                            className="inv-btn-guardar"
                        >
                            Guardar cambios
                        </button>

                    </form>
                </div>
            </div>
        );
    }

    // CATÁLOGO DE PRODUCTOS
    return (
        <div className="inventario">

            <Notificaciones
                mensaje={mensaje}
                tipo={tipoNotificacion}
                onCerrar={cerrarNotificacion}
            />

            {/* Modal de confirmación para eliminar */}
            {mostrarModalEliminar && (
                <div className="inv-modal-fondo">
                    <div className="inv-modal-contenido">

                        <div className="inv-modal-icono">
                            !
                        </div>

                        <h3>¿Eliminar producto?</h3>

                        <p>
                            ¿Estás seguro de que deseas eliminar este producto?
                            Si tiene ventas anteriores, se conservará su
                            historial mediante su desactivación.
                        </p>

                        <div className="inv-modal-acciones">

                            <button
                                type="button"
                                className="inv-modal-cancelar"
                                onClick={() => {
                                    setMostrarModalEliminar(false);
                                    setIdProductoEliminar(null);
                                }}
                            >
                                Cancelar
                            </button>

                            <button
                                type="button"
                                className="inv-modal-eliminar"
                                onClick={confirmarEliminarProducto}
                            >
                                Sí, eliminar
                            </button>

                        </div>
                    </div>
                </div>
            )}

            {/* Barra superior */}
            <div className="inv-barra-superior">

                <input
                    className="inv-buscador"
                    type="text"
                    placeholder="🔍 Buscar producto por nombre o código..."
                    value={busqueda}
                    maxLength={150}
                    onChange={e => { setBusqueda(e.target.value); setPagina(1); }}
                />

                {esAdmin && (
                    <button
                        className="inv-btn-nuevo"
                        onClick={abrirCrear}
                    >
                        ➕ Nuevo Producto
                    </button>
                )}

            </div>

            {/* Tabla de productos */}
            {esAdmin && <form className="inv-nueva-categoria" onSubmit={crearCategoria}>
                <label htmlFor="nueva-categoria">Nueva categoría</label>
                <input id="nueva-categoria" maxLength={100} required value={nuevaCategoria}
                    onChange={event => setNuevaCategoria(event.target.value)} />
                <button type="submit" disabled={guardandoCategoria || !nuevaCategoria.trim()} className="inv-btn-nuevo">Crear categoría</button>
            </form>}

            <Paginacion datos={paginacion} etiqueta="productos" cargando={cargando} onPagina={setPagina} />
            <div className="inv-contenedor-tabla">

                <table>
                    <thead>
                        <tr>
                            <th>CÓDIGO</th>
                            <th>DESCRIPCIÓN</th>
                            <th>PRECIO</th>
                            <th>STOCK</th>

                            {esAdmin && (
                                <th style={{ textAlign: 'center' }}>
                                    ACCIONES
                                </th>
                            )}
                        </tr>
                    </thead>

                    <tbody>
                        {productos.map(p => {

                            const valorStock = Number(p.stock_actual ?? 0);
                            const minimoStock = Number(p.stock_minimo ?? 5);

                            return (
                                <tr key={p.id_producto}>

                                    <td className="inv-codigo">
                                        {p.codigo_barras}
                                    </td>

                                    <td className="inv-descripcion">
                                        {p.descripcion}
                                    </td>

                                    <td className="inv-precio">
                                        ${formatoDinero(p.precio_venta)}
                                    </td>

                                    <td style={tdStyle}>
                                        <span
                                            className={`inv-stock ${
                                                valorStock <= minimoStock
                                                    ? 'inv-stock-bajo'
                                                    : 'inv-stock-normal'
                                            }`}
                                        >
                                            {valorStock}
                                        </span>
                                    </td>

                                    {esAdmin && (
                                        <td>
                                            <div className="inv-acciones">

                                                {/* Editar producto y stock */}
                                                <button
                                                    onClick={() => abrirEditar(p)}
                                                    className="inv-btn-accion"
                                                    title="Editar producto y existencias"
                                                >
                                                    ✏️
                                                </button>

                                                {/* Eliminar producto */}
                                                <button
                                                    onClick={() =>
                                                        eliminarProducto(p.id_producto)
                                                    }
                                                    className="inv-btn-accion"
                                                    title="Eliminar producto"
                                                >
                                                    🗑️
                                                </button>

                                            </div>
                                        </td>
                                    )}

                                </tr>
                            );
                        })}

                        {productos.length === 0 && (
                            <tr>
                                <td
                                    colSpan={esAdmin ? 5 : 4}
                                    style={{
                                        textAlign: 'center',
                                        padding: '25px',
                                        color: '#64748b'
                                    }}
                                >
                                    No se encontraron productos.
                                </td>
                            </tr>
                        )}

                    </tbody>
                </table>
            </div>
            <Paginacion datos={paginacion} etiqueta="productos" cargando={cargando} onPagina={setPagina} />
        </div>
    );
}

const tdStyle = {
    padding: '15px',
    color: '#475569',
    fontSize: '14px'
};
