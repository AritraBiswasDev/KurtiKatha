import pino from 'pino';

export const logger = pino({
  level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
  redact: {
    paths: [
      'password',
      '*.password',
      'token',
      '*.token',
      'secret',
      '*.secret',
      'cookie',
      '*.cookie',
      'headers.cookie',
      'headers.authorization',
      'headers["x-razorpay-signature"]',
      'authorization',
      'req.headers.cookie',
      'req.headers.authorization',
      'razorpaySignature',
      '*.razorpaySignature',
      'phone',
      '*.phone',
      'email',
      '*.email',
      'address',
      '*.address',
      'shippingAddressSnapshot',
      'buyerSnapshot',
    ],
    censor: '[REDACTED]',
  },
  formatters: {
    level(label) {
      return { level: label };
    },
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});
