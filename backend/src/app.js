
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const helmet = require('helmet');

const { notFound, errorHandler } = require('./middlewares/errorHandler');
const rutasAPI = require('./routes/indexRoutes');

const app = express();

// Middlewares globales
app.use(cors());
app.use(morgan('dev'));
app.use(helmet());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Ruta principal
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'API Minimercado JD funcionando en línea'
  });
});

// Comprobar estado del servidor
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Servidor operando correctamente',
    timestamp: new Date().toISOString()
  });
});

// Rutas de la API
app.use('/api', rutasAPI);

// Middleware para rutas no encontradas
app.use(notFound);

// Middleware global para errores
app.use(errorHandler);

module.exports = app;
