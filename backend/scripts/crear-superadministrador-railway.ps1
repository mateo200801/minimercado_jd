param(
    [string]$Usuario = 'admin-plataforma',
    [switch]$Verificar
)

$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
$encodingAnterior = $OutputEncoding
$variablesAnteriores = @{}
try {
    $backend = railway.cmd variable list --service backend --environment production --json | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron verificar los datos de conexión del backend.' }
    $mysql = railway.cmd variable list --service MySQL --environment production --json | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron verificar los datos de conexión de MySQL.' }

    if (-not $backend.DB_HOST -or $backend.DB_HOST -ne $mysql.MYSQLHOST -or
        -not $backend.DB_NAME -or $backend.DB_NAME -ne $mysql.MYSQL_DATABASE -or
        -not $mysql.RAILWAY_TCP_PROXY_DOMAIN -or -not $mysql.RAILWAY_TCP_PROXY_PORT -or
        -not $backend.DB_USER -or -not $backend.DB_PASSWORD) {
        throw 'La configuración de la base de producción no coincide con el servicio MySQL vinculado.'
    }

    $variables = @{
        DB_HOST = $mysql.RAILWAY_TCP_PROXY_DOMAIN
        DB_PORT = $mysql.RAILWAY_TCP_PROXY_PORT
        DB_USER = $backend.DB_USER
        DB_PASSWORD = $backend.DB_PASSWORD
        DB_NAME = $backend.DB_NAME
        DB_SSL = 'required'
    }
    foreach ($key in $variables.Keys) {
        $variablesAnteriores[$key] = [Environment]::GetEnvironmentVariable($key)
        [Environment]::SetEnvironmentVariable($key, [string]$variables[$key])
    }

    if ($Verificar) {
        node -e "const db=require('./src/config/db'); db.query('SELECT id_administrador FROM administradores_plataforma LIMIT 0').then(()=>console.log('Conexión con el esquema de plataforma verificada.')).catch(e=>{console.error(e.code||e.name);process.exitCode=1;}).finally(()=>db.end());"
        if ($LASTEXITCODE -ne 0) { throw 'Falló la verificación de la base.' }
        return
    }

    $secure = Read-Host "Contraseña nueva de $Usuario para la plataforma publicada" -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
        $OutputEncoding = [Text.UTF8Encoding]::new($false)
        [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) | node scripts/crear-superadministrador.js $Usuario
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear el superadministrador.' }
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        $secure.Dispose()
    }
} finally {
    $OutputEncoding = $encodingAnterior
    foreach ($key in $variablesAnteriores.Keys) {
        [Environment]::SetEnvironmentVariable($key, $variablesAnteriores[$key])
    }
    Pop-Location
}
