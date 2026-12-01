const bcrypt = require('bcryptjs');
const db = require('../src/config/db');
const { validPassword } = require('../src/config/security');

async function main() {
    const user = process.argv[2]?.trim();
    if (!user || !/^[a-zA-Z0-9_.-]{3,50}$/.test(user) || process.stdin.isTTY) {
        throw new Error('Indica un usuario válido y envía la contraseña por la entrada estándar.');
    }
    process.stdin.setEncoding('utf8');
    let input = '';
    for await (const chunk of process.stdin) {
        input += chunk;
        if (input.length > 100) throw new Error('La contraseña es demasiado larga.');
    }
    const password = input.replace(/\r?\n$/, '');
    if (!validPassword(password)) throw new Error('Usa al menos 12 caracteres y como máximo 72 bytes.');
    const hash = await bcrypt.hash(password, 12);
    await db.execute('INSERT INTO administradores_plataforma (usuario, contrasena) VALUES (?, ?)', [user, hash]);
    console.log('Superadministrador creado.');
}

main().catch(error => {
    console.error(error.code === 'ER_DUP_ENTRY' ? 'El usuario global ya existe.' : error.code || error.message);
    process.exitCode = 1;
}).finally(() => db.end());
