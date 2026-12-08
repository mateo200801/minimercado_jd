
import { useState, useEffect, useRef } from 'react';
import API_URL, { apiFetch } from './config/api';
import './App.css';
import './responsive.css';

import Login from './pages/Login';
import Register from './pages/Register';
import RecuperarVendedor from './pages/RecuperarVendedor';
import PuntoDeVenta from './pages/PuntoDeVenta';
import Inventario from './pages/Inventario';
import { nombreNegocioVisible } from './utils/nombreNegocio';
import HistorialVentas from './pages/HistorialVentas';
import CorteCaja from './pages/CorteCaja';
import GestionPersonal from './pages/GestionPersonal';
import Dashboard from './pages/Dashboard';
import Notificaciones from './components/Notificaciones';

const modulos = {
  dashboard: 'Dashboard', pos: 'Punto de venta', inventario: 'Inventario', historial: 'Historial de ventas',
  corte: 'Corte de caja', personal: 'Gestión de personal'
};

// Recuperar una sesión válida guardada en el navegador.
const leerSesionGuardada = () => {
  try {
    const guardada = localStorage.getItem('sesion_pos');

    if (!guardada) return null;

    const sesion = JSON.parse(guardada);

    if (
      !sesion.token ||
      !sesion.usuario ||
      !sesion.negocio
    ) {
      localStorage.removeItem('sesion_pos');
      return null;
    }

    return sesion;

  } catch {
    try { localStorage.removeItem('sesion_pos'); } catch { /* El almacenamiento está bloqueado. */ }
    return null;
  }
};

// Determinar el primer módulo que puede utilizar el usuario.
const obtenerVistaInicial = (sesion) => {
  if (!sesion?.usuario) return 'pos';

  const usuario = sesion.usuario;
  const esAdmin = usuario.rol?.toUpperCase() === 'ADMIN';
  const permisos = usuario.permisos || [];

  if (esAdmin) return 'dashboard';

  if (permisos.includes('pos')) return 'pos';

  if (permisos.length > 0) return permisos[0];

  return '';
};

export default function App() {
  const [sesionActiva, setSesionActiva] = useState(
    () => leerSesionGuardada()
  );

  const [vistaActual, setVistaActual] = useState(
    () => obtenerVistaInicial(leerSesionGuardada())
  );

  const [vistaAcceso, setVistaAcceso] = useState('login');
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [notificacion, setNotificacion] = useState(null);

  // Guarda el stock anterior de cada producto.
  const inventarioAnterior = useRef(null);


  useEffect(() => {
    if (!menuAbierto) return;
    const cerrarConEscape = event => { if (event.key === 'Escape') setMenuAbierto(false); };
    window.addEventListener('keydown', cerrarConEscape);
    return () => window.removeEventListener('keydown', cerrarConEscape);
  }, [menuAbierto]);

  // Revisar productos agotados y detectar cambios de existencias.
  useEffect(() => {
    if (!sesionActiva?.token) return;

    const esAdmin =
      sesionActiva.usuario?.rol?.toUpperCase() === 'ADMIN';

    const permisos = sesionActiva.usuario?.permisos || [];

    // Solo consultar inventario si el usuario tiene acceso a POS o inventario.
    if (
      !esAdmin &&
      !permisos.includes('pos') &&
      !permisos.includes('inventario')
    ) {
      inventarioAnterior.current = null;
      return;
    }

    let cancelado = false;

    const revisarInventario = async () => {
      try {
        const respuesta = await apiFetch(`${API_URL}/api/productos?vista=alertas`, {
          headers: {
            Authorization: `Bearer ${sesionActiva.token}`
          }
        });

        const data = await respuesta.json();

        if (
          cancelado ||
          !respuesta.ok ||
          !data.success ||
          !Array.isArray(data.productos)
        ) {
          return;
        }

        const productosActuales = new Map(
          data.productos.map(producto => [
            String(producto.id_producto),
            Number(producto.stock_actual)
          ])
        );

        // Primera revisión: avisar de los productos que ya están agotados.
        if (inventarioAnterior.current === null) {
          inventarioAnterior.current = productosActuales;

          const agotados = data.productos.filter(
            producto => Number(producto.stock_actual) === 0
          );

          if (agotados.length > 0) {
            const nombres = agotados
              .slice(0, 5)
              .map(producto => producto.descripcion)
              .join(', ');

            const adicionales = agotados.length > 5
              ? ` y ${agotados.length - 5} más`
              : '';

            setNotificacion({
              tipo: 'advertencia',
              mensaje: `Hay ${agotados.length} producto(s) agotado(s): ${nombres}${adicionales}. Revisa el inventario.`
            });
          }

          return;
        }

        // Revisiones posteriores: detectar únicamente el cambio de positivo a cero.
        const agotadosAhora = data.productos.filter(producto => {
          const stockAnterior = inventarioAnterior.current.get(
            String(producto.id_producto)
          );

          return (
            stockAnterior !== undefined &&
            stockAnterior > 0 &&
            Number(producto.stock_actual) === 0
          );
        });

        inventarioAnterior.current = productosActuales;

        if (agotadosAhora.length > 0) {
          const nombres = agotadosAhora
            .map(producto => producto.descripcion)
            .join(', ');

          setNotificacion({
            tipo: 'advertencia',
            mensaje: agotadosAhora.length === 1
              ? `${nombres} se ha agotado.`
              : `Se han agotado estos productos: ${nombres}.`
          });
        }

      } catch (error) {
        console.error('Error al revisar productos agotados:', error);
      }
    };

    // Revisar al iniciar sesión.
    revisarInventario();

    // Escuchar cambios de inventario desde los demás módulos.
    const escucharCambios = () => {
      revisarInventario();
    };

    window.addEventListener('inventario:actualizado', escucharCambios);

    return () => {
      cancelado = true;
      window.removeEventListener('inventario:actualizado', escucharCambios);
    };
  }, [sesionActiva]);

  useEffect(() => {
    if (!sesionActiva?.token) return;
    const auth = `Bearer ${sesionActiva.token}`;
    const controller = new AbortController();
    const revoke = event => {
      if (event.detail !== auth) return;
      localStorage.removeItem('sesion_pos');
      setSesionActiva(null);
      setMenuAbierto(false);
      setVistaAcceso('login');
    };
    const check = () => apiFetch(`${API_URL}/api/auth/sesion`, {
      signal: controller.signal, headers: { Authorization: auth }
    }).catch(() => {});
    window.addEventListener('sesion-pos:revocada', revoke);
    window.addEventListener('focus', check);
    const interval = window.setInterval(check, 60_000);
    check();
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener('sesion-pos:revocada', revoke);
      window.removeEventListener('focus', check);
    };
  }, [sesionActiva]);

  // Iniciar sesión correctamente.
  const iniciarSesion = (sesion) => {
    inventarioAnterior.current = null;
    setNotificacion(null);
    setMenuAbierto(false);
    setVistaActual(obtenerVistaInicial(sesion));
    setSesionActiva(sesion);
  };

  // Cerrar sesión.
  const cerrarSesion = () => {
    inventarioAnterior.current = null;

    localStorage.removeItem('sesion_pos');

    setSesionActiva(null);
    setVistaActual('pos');
    setVistaAcceso('login');
    setMenuAbierto(false);
    setNotificacion(null);
  };

  // Mostrar login o registro cuando no existe sesión.
  if (!sesionActiva) {
    return (
      <div style={{
        width: '100%',
        minHeight: '100vh',
        display: 'flex',
        padding: 0,
        margin: 0,
        boxSizing: 'border-box'
      }}>

        {vistaAcceso === 'registro' ? (
          <Register
            onVolverLogin={() => setVistaAcceso('login')}
          />
        ) : vistaAcceso === 'recuperacion' ? (
          <RecuperarVendedor onVolverLogin={() => setVistaAcceso('login')} />
        ) : (
          <Login
            onLogin={iniciarSesion}
            onIrRegistro={() => setVistaAcceso('registro')}
            onRecuperar={() => setVistaAcceso('recuperacion')}
          />
        )}

      </div>
    );
  }

  const esAdmin =
    sesionActiva.usuario.rol?.toUpperCase() === 'ADMIN';

  const permisos = sesionActiva.usuario.permisos || [];

  const tienePermiso = (modulo) => {
    return esAdmin || permisos.includes(modulo);
  };

  const cambiarModulo = (modulo) => {
    if (tienePermiso(modulo)) {
      setVistaActual(modulo);
      if (window.matchMedia('(max-width: 850px)').matches) setMenuAbierto(false);
    }
  };

  return (
    <div className="app-principal" style={{
      display: 'flex',
      height: '100vh',
      width: '100%',
      overflow: 'hidden'
    }}>

      {menuAbierto && <button type="button" className="menu-fondo" aria-label="Cerrar menú" onClick={() => setMenuAbierto(false)} />}
      {/* MENÚ LATERAL */}
      <div
        id="menu-modulos"
        inert={!menuAbierto}
        className={`menu-lateral ${menuAbierto ? 'abierto' : 'cerrado'}`}
        style={{
          width: menuAbierto ? '260px' : '0px',
          minWidth: menuAbierto ? '260px' : '0px',
          background: '#1f3b58',
          color: 'white',
          display: 'flex',
          flexDirection: 'column',
          padding: menuAbierto ? '20px' : '0px',
          boxSizing: 'border-box',
          height: '100vh',
          overflow: 'hidden',
          transition: 'all 0.3s ease'
        }}
      >
        <h3 style={{
          margin: '0 0 5px 0',
          fontSize: '18px'
        }}>
          {sesionActiva.negocio?.nombre || 'Mi negocio'}
        </h3>

        <p style={{
          fontSize: '13px',
          color: '#cbd5e1',
          marginBottom: '25px',
          borderBottom: '1px solid #2c5282',
          paddingBottom: '10px'
        }}>
          👤 {sesionActiva.usuario.nombre} <br />

          <span style={{
            fontSize: '11px',
            background: '#2c5282',
            padding: '2px 6px',
            borderRadius: '4px',
            display: 'inline-block',
            marginTop: '4px'
          }}>
            Rol: {sesionActiva.usuario.rol}
          </span>
        </p>

        <div style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          flex: 1
        }}>

          {tienePermiso('dashboard') && (
            <button
              onClick={() => cambiarModulo('dashboard')}
              style={btnMenuStyle(vistaActual === 'dashboard')}
            >
              📊 Dashboard
            </button>
          )}

          {tienePermiso('pos') && (
            <button
              onClick={() => cambiarModulo('pos')}
              style={btnMenuStyle(vistaActual === 'pos')}
            >
              🛒 Punto de Venta
            </button>
          )}

          {tienePermiso('inventario') && (
            <button
              onClick={() => cambiarModulo('inventario')}
              style={btnMenuStyle(vistaActual === 'inventario')}
            >
              📦 Inventario y Modificar
            </button>
          )}

          {tienePermiso('historial') && (
            <button
              onClick={() => cambiarModulo('historial')}
              style={btnMenuStyle(vistaActual === 'historial')}
            >
              📜 Historial de Ventas
            </button>
          )}

          {tienePermiso('corte') && (
            <button
              onClick={() => cambiarModulo('corte')}
              style={btnMenuStyle(vistaActual === 'corte')}
            >
              💰 Corte de Caja
            </button>
          )}

          {esAdmin && (
            <button
              onClick={() => cambiarModulo('personal')}
              style={btnMenuStyle(vistaActual === 'personal')}
            >
              👥 Gestión de Personal
            </button>
          )}

        </div>

        {/* CERRAR SESIÓN */}
        <div>
          <button
            onClick={cerrarSesion}
            style={{
              width: '100%',
              padding: '10px',
              background: '#dc3545',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              fontWeight: 'bold'
            }}
          >
            Cerrar Sesión
          </button>
        </div>
      </div>

      {/* ÁREA DE TRABAJO */}
      <div
        className="area-trabajo"
        style={{
          flex: 1,
          height: '100vh',
          overflow: 'hidden',
          background: '#eef2f5',
          display: 'flex',
          flexDirection: 'column'
        }}
      >

        {/* BARRA SUPERIOR */}
        <header className="jd-modulo-barra" style={{
          height: '60px',
          minHeight: '60px',
          display: 'flex',
          alignItems: 'center',
          padding: '0 15px',
          boxSizing: 'border-box',
          background: '#f1f5f9',
          borderBottom: '1px solid #e2e8f0'
        }}>
          <button type="button"
            onClick={() => setMenuAbierto(!menuAbierto)}
            aria-expanded={menuAbierto}
            aria-controls="menu-modulos"
            aria-label={menuAbierto ? 'Ocultar menú' : 'Mostrar menú'}
            style={{
              width: '45px',
              height: '42px',
              background: '#1f3b58',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              fontSize: '25px',
              cursor: 'pointer',
              boxShadow: '0 3px 10px rgba(0,0,0,0.15)'
            }}
          >
            <span aria-hidden="true">☰</span>
          </button>
          <div className="jd-modulo-etiqueta">
            <strong>{nombreNegocioVisible(sesionActiva.negocio)}</strong>
            <span>{modulos[vistaActual] || 'Inicio'}</span>
          </div>
        </header>

        {/* CONTENIDO DE CADA SECCIÓN */}
        <div style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto'
        }}>

          {vistaActual === 'dashboard' && tienePermiso('dashboard') && (
            <Dashboard />
          )}

          {vistaActual === 'pos' && tienePermiso('pos') && (
            <PuntoDeVenta />
          )}

          {vistaActual === 'inventario' && tienePermiso('inventario') && (
            <Inventario />
          )}

          {vistaActual === 'historial' && tienePermiso('historial') && (
            <HistorialVentas />
          )}

          {vistaActual === 'corte' && tienePermiso('corte') && (
            <CorteCaja />
          )}

          {vistaActual === 'personal' && esAdmin && (
            <GestionPersonal onContrasenaCambiada={cerrarSesion} />
          )}

          {!esAdmin && permisos.length === 0 && (
            <div style={{
              padding: '40px',
              textAlign: 'center',
              color: '#64748b'
            }}>
              Tu usuario todavía no tiene módulos habilitados.
              Comunícate con el administrador.
            </div>
          )}

        </div>
      </div>

      {/* NOTIFICACIÓN GLOBAL */}
      {notificacion && (
        <Notificaciones
          mensaje={notificacion.mensaje}
          tipo={notificacion.tipo}
          onCerrar={() => setNotificacion(null)}
        />
      )}

    </div>
  );
}

const btnMenuStyle = (activo) => ({
  width: '100%',
  textAlign: 'left',
  padding: '13px 15px',
  background: activo
    ? 'linear-gradient(135deg, #2563eb, #0891b2)'
    : 'transparent',
  color: activo ? '#ffffff' : '#cbd5e1',
  border: activo
    ? '1px solid rgba(255,255,255,0.18)'
    : '1px solid transparent',
  borderRadius: '10px',
  cursor: 'pointer',
  fontSize: '14px',
  fontWeight: activo ? '700' : '500',
  boxShadow: activo
    ? '0 4px 12px rgba(37,99,235,0.28)'
    : 'none',
  transition: 'all 0.2s ease'
});
