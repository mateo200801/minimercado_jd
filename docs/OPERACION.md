# Operación de Minimercado JD

## Inicio local en Windows

Usa Node.js 24, npm y un servidor MySQL 8.0. Los siguientes comandos parten de la copia existente del proyecto.

```powershell
Set-Location C:\Users\mateo\minimercado-jd
npm.cmd ci --prefix backend
npm.cmd ci --prefix frontend
if (-not (Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
if (-not (Test-Path frontend\.env)) { Copy-Item frontend\.env.example frontend\.env }
```

Abre `backend\.env` y configura `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` y `DB_NAME` para tu instancia local. Define `JWT_SECRET` y `PLATFORM_JWT_SECRET` con valores aleatorios diferentes. Este comando genera dos valores. Guárdalos en el archivo local y en el gestor de secretos que uses.

```powershell
node -e "for(let i=0;i<2;i++) console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Para una base nueva, crea una base vacía y carga el esquema. Los comandos de MySQL muestran una solicitud de contraseña que no la guarda en el historial de PowerShell.

```powershell
$mysql = 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe'
& $mysql -h 127.0.0.1 -P 3306 -u root -p -e "CREATE DATABASE minimercado_jd CHARACTER SET utf8mb4"
& $mysql -h 127.0.0.1 -P 3306 -u root -p minimercado_jd -e "SOURCE C:/Users/mateo/minimercado-jd/database/mysql-base.sql"
Set-Location C:\Users\mateo\minimercado-jd\backend
npm.cmd run migrate
npm.cmd start
```

Para una base SaaS existente con el esquema de referencia, aplica únicamente las migraciones versionadas. `database/schema.sql` pertenece a la versión histórica en SQLite. Si el entorno usa la base MySQL anterior a SaaS, sigue el procedimiento de conversión de un solo negocio más abajo.

En otra ventana de PowerShell ejecuta lo siguiente.

```powershell
Set-Location C:\Users\mateo\minimercado-jd\frontend
npm.cmd run dev -- --host localhost --port 5173 --strictPort
Invoke-RestMethod http://localhost:4000/api/health
```

Abre `http://localhost:5173`. Para el acceso global usa `http://localhost:5173/plataforma`.

## Identidad y permisos

Los accesos de negocio usan el identificador único, usuario y contraseña. El registro crea el negocio en estado Pendiente y su propietario en una transacción. Cada operación protegida toma el negocio y el usuario de la sesión verificada. Las consultas y las relaciones compuestas aíslan productos, categorías, ventas y detalles. Cada solicitud vuelve a consultar el estado de la cuenta y del negocio. Suspender un negocio, desactivar un cajero o restablecer su contraseña revoca sus sesiones. Reactivar el acceso requiere iniciar sesión de nuevo.

El acceso global usa su propia tabla de cuentas y su propio secreto JWT. El panel global administra estados y consulta indicadores de plataforma. El administrador del negocio gestiona su inventario y personal. Los cajeros tienen permisos individuales para POS, consulta de inventario, historial, corte y Dashboard. El registro de venta usa el folio para identificar reintentos dentro de cada negocio.

## Crear el primer superadministrador

Ejecuta el comando en una máquina autorizada, con el backend apuntando a la base correcta y las migraciones aplicadas. Usa PowerShell 7 y un nombre de usuario de 3 a 50 caracteres. El programa lee la contraseña desde entrada estándar. PowerShell muestra el texto enmascarado.

```powershell
Set-Location C:\Users\mateo\minimercado-jd\backend
$entrada = Read-Host 'Contraseña del superadministrador' -AsSecureString
$puntero = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($entrada)
$encodingAnterior = $OutputEncoding
try {
    $OutputEncoding = [Text.UTF8Encoding]::new($false)
    [Runtime.InteropServices.Marshal]::PtrToStringBSTR($puntero) | node scripts/crear-superadministrador.js admin-plataforma
    if ($LASTEXITCODE -ne 0) { throw 'No se creó el superadministrador' }
} finally {
    $OutputEncoding = $encodingAnterior
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($puntero)
    $entrada.Dispose()
}
```

Para la plataforma publicada, desde la copia del repositorio vinculada a Railway ejecuta el asistente siguiente. Usa la sesión autenticada de Railway e introduce tu contraseña directamente en PowerShell cuando aparezca la solicitud enmascarada.

```powershell
Set-Location C:\Users\mateo\minimercado-jd
.\backend\scripts\crear-superadministrador-railway.ps1 -Verificar
.\backend\scripts\crear-superadministrador-railway.ps1 -Usuario 'admin-plataforma'
```

Entra a `https://minimercado-jd.pages.dev/plataforma` con la cuenta que acabas de crear. Busca el negocio registrado y confirma Activar cuando corresponda. Puedes suspender o reactivar desde el mismo panel. La suspensión conserva las ventas y los demás registros.

## Respaldo y migraciones

Conserva un respaldo privado antes de cada actualización. Usa una cuenta MySQL autorizada e ingresa la contraseña en la solicitud interactiva. Sustituye los valores de conexión por los del entorno a respaldar.

```powershell
$dump = 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe'
$hostMysql = Read-Host 'Servidor MySQL'
$puertoMysql = Read-Host 'Puerto MySQL'
$usuarioMysql = Read-Host 'Usuario MySQL'
$baseMysql = Read-Host 'Nombre de la base'
$respaldo = Join-Path (Get-Location) ('respaldo-' + (Get-Date -Format yyyyMMdd-HHmmss) + '.sql')
& $dump --host=$hostMysql --port=$puertoMysql --user=$usuarioMysql -p --ssl-mode=REQUIRED --single-transaction --quick --no-tablespaces --set-gtid-purged=OFF --column-statistics=0 --result-file=$respaldo $baseMysql
if ($LASTEXITCODE -ne 0) { throw 'Falló el respaldo' }
Get-FileHash -LiteralPath $respaldo -Algorithm SHA256
```

Ejecuta el respaldo desde una carpeta privada fuera del repositorio. Para una instancia local sin TLS, quita `--ssl-mode=REQUIRED`. Antes de una restauración, confirma la integridad y carga el archivo en una instancia MySQL separada y vacía con `mysql -p base_recuperacion -e "SOURCE ruta/al/respaldo.sql"`. Una restauración directa en producción requiere una ventana de mantenimiento y autorización.

| Migración | Cambios |
| --- | --- |
| 000 | Solo para una base histórica de un único negocio. Asocia sus registros al negocio confirmado, habilita cuentas y categorías propias por negocio y conserva folios e importes. |
| 001 | Tabla de superadministradores, versiones de sesión y registro de reintentos por negocio. |
| 002 | Relación verificada entre cajero y negocio para ventas nuevas de la API, índice para cortes y costo histórico desde el momento de la venta. |

Las ventas anteriores conservan su referencia original. Cuando falta el costo histórico, los reportes usan el costo vigente del producto. Las sentencias DDL de MySQL se confirman por separado. El ejecutor registra la huella de cada paso y evita dos ejecuciones simultáneas. Si un paso falla, revisa `schema_migrations` y la estructura de la tabla antes de continuar. Si hubo una interrupción entre el cambio y su registro, verifica el DDL en una copia aislada antes de reconciliar ese paso. Para volver a una versión anterior de la aplicación, conserva las columnas y tablas adicionales y restaura primero el código. Eliminar esas estructuras después de usarlas puede perder información.

### Conversión de la base histórica de Railway

La base que usa el servicio publicado es distinta de la base configurada originalmente en el archivo local. Confirma el nombre y el identificador del dueño de los registros, realiza un respaldo privado de la **base de Railway** y verifica que las credenciales apuntan a su servidor MySQL. Para aplicar desde Windows usa el host y puerto públicos del proxy TCP de MySQL y las credenciales de la misma base. El servidor publicado continúa usando su host privado. Al ejecutar la migración mediante el proxy TCP público, usa `DB_SSL=required` para exigir una conexión cifrada.

```powershell
Set-Location C:\Users\mateo\minimercado-jd\backend
node scripts/migrate.js --apply --legado 'Minimercado JD' 'minimercado-jd'
```

Usa ese nombre e identificador únicamente si son los autorizados. El comando aplica 000 y después 001 y 002. Preserva los identificadores históricos, folios, importes y referencias originales. La conversión establece el negocio como Activo y asigna al cajero histórico los permisos iniciales de punto de venta, consulta de inventario e historial. El administrador del negocio puede ajustar esos permisos. Después de habilitar nuevos negocios, volver al esquema de un solo negocio requeriría un plan separado y podría perder operaciones nuevas. Conserva el respaldo anterior.

## Prueba temporal de latencia

Desde PowerShell y con las variables de conexión del entorno que quieres medir, ejecuta lo siguiente.

```powershell
Set-Location C:\Users\mateo\minimercado-jd\backend
node scripts/medir-latencia.js
```

El script carga 10.000 productos ficticios en una tabla temporal de una sola conexión, con los índices del inventario. Verifica el recuento, la separación por negocio y la eliminación de la tabla. Devuelve la duración total de la carga y los percentiles de las consultas secuenciales. Los tiempos incluyen la conexión de red y la recepción de resultados en el equipo que ejecuta la prueba.

## Pruebas y despliegue

En una instancia local aislada, usa un nombre `jd_test_*`, define explícitamente `DB_HOST=127.0.0.1` y `NODE_ENV=test`, y aplica el esquema base y las migraciones. El comando de integración genera cuentas y negocios ficticios. Usa una base dedicada a pruebas.

```powershell
Set-Location C:\Users\mateo\minimercado-jd\backend
$env:NODE_ENV = 'test'
$env:DB_HOST = '127.0.0.1'
$env:DB_NAME = 'jd_test_local'
# Define DB_PORT, DB_USER, DB_PASSWORD, JWT_SECRET y PLATFORM_JWT_SECRET para esta instancia.
npm.cmd run migrate
npm.cmd test
```

En Railway configura `NODE_ENV=production`, los cinco valores `DB_*`, dos secretos JWT independientes y `CORS_ORIGINS=https://minimercado-jd.pages.dev`. El límite de solicitudes usa la dirección que comunica el proxy de Railway en el entorno publicado. En otros entornos, ajusta `TRUST_PROXY_HOPS` si hay un proxy inverso de confianza. El servidor lee el puerto dinámico `PORT` y verifica MySQL antes de escuchar. El health check es `/api/health`.

Para publicar, parte de un commit revisado. En Railway usa el servicio existente con raíz `backend`. En Cloudflare Pages el comando de compilación es `npm run build` desde `frontend`, la salida es `dist` y la variable de compilación `VITE_API_URL` usa el dominio de Railway. En el proyecto de subida directa, compila localmente y sube solo la carpeta de salida.

```powershell
Set-Location C:\Users\mateo\minimercado-jd
railway.cmd up backend --path-as-root --service backend --environment production --detach
railway.cmd deployment list --service backend --environment production
$env:VITE_API_URL = 'https://backend-production-59c696a0.up.railway.app'
npm.cmd run build --prefix frontend
wrangler.cmd pages deploy frontend/dist --project-name minimercado-jd --branch main
Invoke-RestMethod https://backend-production-59c696a0.up.railway.app/api/health
Invoke-WebRequest -UseBasicParsing https://minimercado-jd.pages.dev/plataforma
```

Si falla el inicio, revisa `railway.cmd logs --service backend --environment production --lines 100`, la configuración de secretos y el resultado de las migraciones. Si el navegador bloquea solicitudes, compara el origen exacto con `CORS_ORIGINS` y la dirección de la API que se usó en la compilación. Si hay una regresión después de publicar, puedes volver al despliegue anterior de Railway o Cloudflare desde su panel. Después verifica salud, acceso y flujos principales con una cuenta autorizada. Conserva los backups fuera de Git.
