function getTimestamp() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date()).reduce((values, part) => {
    values[part.type] = part.value;
    return values;
  }, {});
  return `${parts.year}${parts.month}${parts.day}${parts.hour}${parts.minute}${parts.second}`;
}

function getBaseUrl() {
  return process.env.MPESA_ENV === 'sandbox'
    ? 'https://sandbox.safaricom.co.ke'
    : 'https://api.safaricom.co.ke';
}

function missingConfig() {
  return [
    'MPESA_CONSUMER_KEY',
    'MPESA_CONSUMER_SECRET',
    'MPESA_SHORTCODE',
    'MPESA_PASSKEY',
    'MPESA_CALLBACK_URL',
  ].filter(key => !process.env[key]);
}

function isConfigured() {
  return missingConfig().length === 0;
}

function assertConfigured() {
  const missing = missingConfig();
  if (missing.length) {
    const error = new Error(`M-Pesa is not configured. Missing ${missing.join(', ')}.`);
    error.status = 503;
    throw error;
  }
}

async function readJson(response) {
  try { return await response.json(); } catch { return {}; }
}

async function getAccessToken() {
  assertConfigured();
  const credentials = Buffer.from(
    `${process.env.MPESA_CONSUMER_KEY}:${process.env.MPESA_CONSUMER_SECRET}`
  ).toString('base64');
  const response = await fetch(
    `${getBaseUrl()}/oauth/v1/generate?grant_type=client_credentials`,
    {
      headers: { Authorization: `Basic ${credentials}` },
      signal: AbortSignal.timeout(15000),
    }
  );
  const payload = await readJson(response);
  if (!response.ok || !payload.access_token) {
    const error = new Error(
      `M-Pesa rejected the server's credentials (${response.status}). Check that the consumer key, secret, shortcode and passkey are the ${process.env.MPESA_ENV === 'sandbox' ? 'sandbox' : 'live production'} ones.`
    );
    error.status = 502;
    throw error;
  }
  return payload.access_token;
}

async function initiateStk({ phone, amount, accountReference, transactionDesc }) {
  let accessToken;
  try {
    accessToken = await getAccessToken();
  } catch (error) {
    error.stkRequestNotSent = true;
    throw error;
  }
  const timestamp = getTimestamp();
  const password = Buffer.from(
    `${process.env.MPESA_SHORTCODE}${process.env.MPESA_PASSKEY}${timestamp}`
  ).toString('base64');
  const response = await fetch(`${getBaseUrl()}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      BusinessShortCode: process.env.MPESA_SHORTCODE,
      Password: password,
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: Math.max(1, Math.round(Number(amount))),
      PartyA: phone,
      PartyB: process.env.MPESA_SHORTCODE,
      PhoneNumber: phone,
      CallBackURL: process.env.MPESA_CALLBACK_URL,
      AccountReference: accountReference.slice(0, 12),
      TransactionDesc: transactionDesc.slice(0, 13),
    }),
    signal: AbortSignal.timeout(20000),
  });
  const payload = await readJson(response);
  if (!response.ok || payload.ResponseCode !== '0' || !payload.CheckoutRequestID) {
    const error = new Error(payload.errorMessage || payload.ResponseDescription || 'M-Pesa could not start the payment request.');
    error.status = 502;
    throw error;
  }
  return payload;
}

async function queryStkStatus(checkoutRequestId) {
  const accessToken = await getAccessToken();
  const timestamp = getTimestamp();
  const password = Buffer.from(
    `${process.env.MPESA_SHORTCODE}${process.env.MPESA_PASSKEY}${timestamp}`
  ).toString('base64');
  const response = await fetch(`${getBaseUrl()}/mpesa/stkpushquery/v1/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      BusinessShortCode: process.env.MPESA_SHORTCODE,
      Password: password,
      Timestamp: timestamp,
      CheckoutRequestID: checkoutRequestId,
    }),
    signal: AbortSignal.timeout(20000),
  });
  const payload = await readJson(response);
  if (!response.ok || payload.ResponseCode !== '0') {
    const error = new Error('Could not verify the M-Pesa payment status.');
    error.status = 502;
    throw error;
  }
  return payload;
}

module.exports = { initiateStk, queryStkStatus, isConfigured };
