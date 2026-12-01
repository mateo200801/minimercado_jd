const { timingSafeEqual } = require('node:crypto');
const jwt = require('jsonwebtoken');

const issuer = 'minimercado-jd';

function secret(scope) {
    const key = process.env[scope === 'plataforma' ? 'PLATFORM_JWT_SECRET' : 'JWT_SECRET'];
    if (!key || Buffer.byteLength(key) < 32) throw new Error('Falta configurar un secreto JWT de al menos 32 bytes.');
    return key;
}

function validateSecrets() {
    const businessKey = Buffer.from(secret('negocio'));
    const platformKey = Buffer.from(secret('plataforma'));
    if (businessKey.length === platformKey.length && timingSafeEqual(businessKey, platformKey)) {
        throw new Error('Usa secretos JWT diferentes para negocios y plataforma.');
    }
}

function signSession(scope, claims, expiresIn = scope === 'plataforma' ? '30m' : '8h') {
    return jwt.sign(claims, secret(scope), {
        algorithm: 'HS256', issuer, audience: scope,
        expiresIn
    });
}

function verifySession(scope, req) {
    const match = /^Bearer ([^\s]+)$/.exec(req.get('Authorization') || '');
    if (!match) throw new Error('Se requiere autenticación.');
    return verifyToken(scope, match[1]);
}

function verifyToken(scope, token) {
    return jwt.verify(token, secret(scope), { algorithms: ['HS256'], issuer, audience: scope });
}

function validPassword(password, minLength = 12) {
    return typeof password === 'string' && password.length >= minLength && Buffer.byteLength(password) <= 72;
}

const MIN_CONTRASENA_NEGOCIO = 6;
const MENSAJE_CONTRASENA_NEGOCIO = `Usa al menos ${MIN_CONTRASENA_NEGOCIO} caracteres y como máximo 72 bytes.`;
const validBusinessPassword = password => validPassword(password, MIN_CONTRASENA_NEGOCIO);

module.exports = { signSession, verifySession, verifyToken, validateSecrets, validPassword,
    validBusinessPassword, MENSAJE_CONTRASENA_NEGOCIO };
