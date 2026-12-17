/**
 * One-time script to obtain a Google OAuth2 refresh token for Calendar API access.
 *
 * Usage:
 *   1. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local
 *   2. Run: node scripts/get-google-token.js
 *   3. Open the URL printed in the terminal and authorize access
 *   4. Copy the code from the redirect URL and paste it when prompted
 *   5. Copy the printed refresh_token to .env.local as GOOGLE_REFRESH_TOKEN
 *
 * Prerequisites:
 *   - Google Cloud Console: "Google Calendar API" enabled
 *   - OAuth 2.0 credentials (Web App) with redirect URI:
 *     http://localhost:3000/oauth2callback
 */

import { google } from 'googleapis';
import http from 'http';
import readline from 'readline';

const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

if (!clientId || !clientSecret) {
  console.error('Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your environment first.');
  process.exit(1);
}

const REDIRECT_URI = 'http://localhost:3000/oauth2callback';
const SCOPES = ['https://www.googleapis.com/auth/calendar'];

const oAuth2Client = new google.auth.OAuth2(clientId, clientSecret, REDIRECT_URI);

const authUrl = oAuth2Client.generateAuthUrl({
  access_type: 'offline',
  scope: SCOPES,
  prompt: 'consent', // force refresh_token to be issued
});

console.log('\n─────────────────────────────────────────────────');
console.log('Abre esta URL en tu navegador y autoriza el acceso:');
console.log('\n' + authUrl + '\n');
console.log('─────────────────────────────────────────────────\n');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

rl.question('Pega aquí el código de autorización (parámetro "code" de la URL de redirección): ', async (code) => {
  rl.close();
  try {
    const { tokens } = await oAuth2Client.getToken(code.trim());
    console.log('\n✅ Token obtenido correctamente.\n');
    console.log('Agrega esta línea a tu .env.local:');
    console.log(`GOOGLE_REFRESH_TOKEN=${tokens.refresh_token}\n`);
    if (!tokens.refresh_token) {
      console.warn('⚠️  No se recibió refresh_token. Esto pasa si la cuenta ya autorizó esta app previamente.');
      console.warn('   Solución: revoca el acceso en https://myaccount.google.com/permissions y vuelve a correr este script.\n');
    }
  } catch (err) {
    console.error('Error al obtener el token:', err.message);
  }
});
