require('dotenv').config();
const express = require('express');
const axios = require('axios');
const path = require('path');
const QRCode = require('qrcode');
const cookieParser = require('cookie-parser');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cookieParser());
app.use(express.json());
app.use(express.static('public'));

// Management API Token Cache
let managementApiToken = null;
let tokenExpiry = null;

// Function to get Management API token (cached)
async function getManagementApiToken() {
  // Check if we have a valid cached token
  if (managementApiToken && tokenExpiry && Date.now() < tokenExpiry) {
    return managementApiToken;
  }

  const AUTH0_DOMAIN = process.env.AUTH0_DOMAIN || 'your-tenant.auth0.com';
  const AUTH0_MANAGEMENT_CLIENT_ID = process.env.AUTH0_MANAGEMENT_CLIENT_ID;
  const AUTH0_MANAGEMENT_CLIENT_SECRET = process.env.AUTH0_MANAGEMENT_CLIENT_SECRET;

  if (!AUTH0_MANAGEMENT_CLIENT_ID || !AUTH0_MANAGEMENT_CLIENT_SECRET) {
    throw new Error('Management API credentials not configured');
  }

  try {
    const response = await axios.post(`https://${AUTH0_DOMAIN}/oauth/token`, {
      grant_type: 'client_credentials',
      client_id: AUTH0_MANAGEMENT_CLIENT_ID,
      client_secret: AUTH0_MANAGEMENT_CLIENT_SECRET,
      audience: `https://${AUTH0_DOMAIN}/api/v2/`
    });

    managementApiToken = response.data.access_token;
    // Set expiry to 5 minutes before actual expiration for safety
    tokenExpiry = Date.now() + (response.data.expires_in - 300) * 1000;

    return managementApiToken;
  } catch (error) {
    console.error('Failed to get Management API token:', error.response?.data || error.message);
    throw new Error('Failed to authenticate with Auth0 Management API');
  }
}

// Serve index page
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Serve profile page
app.get('/profile', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'profile.html'));
});

// PASSWORD LOGIN
// ROPG (Resource Owner Password Grant) endpoint
app.post('/api/login/password', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  // Auth0 configuration - these should be set as environment variables
  const AUTH0_DOMAIN = process.env.AUTH0_DOMAIN || 'your-tenant.auth0.com';
  const AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID || 'your-client-id';
  const AUTH0_CLIENT_SECRET = process.env.AUTH0_CLIENT_SECRET || 'your-client-secret';
  const AUTH0_AUDIENCE = process.env.AUTH0_AUDIENCE || '';
  const AUTH0_CONNECTION = process.env.AUTH0_CONNECTION || '';

  try {
    const response = await axios.post(`https://${AUTH0_DOMAIN}/oauth/token`, {
      grant_type: 'http://auth0.com/oauth/grant-type/password-realm',
      username: username,
      password: password,
      client_id: AUTH0_CLIENT_ID,
      client_secret: AUTH0_CLIENT_SECRET,
      audience: AUTH0_AUDIENCE || undefined,
      realm: AUTH0_CONNECTION,
      scope: 'openid profile email'
    }, {
      headers: {
        'Content-Type': 'application/json'
      }
    });

    res.json({
      success: true,
      token: response.data.access_token,
      id_token: response.data.id_token,
      expires_in: response.data.expires_in
    });
  } catch (error) {
    const errorData = error.response && error.response.data ? error.response.data : null;
    const errorMessage = errorData || error.message;
    console.error('Auth0 login error:', errorMessage);
    const statusCode = error.response && error.response.status ? error.response.status : 500;
    const errorDescription = errorData && errorData.error_description ? errorData.error_description : 'Authentication failed';
    res.status(statusCode).json({
      error: errorDescription
    });
  }
});

// SIGN UP
// Embedded sign-up endpoint with auto-login
app.post('/api/signup', async (req, res) => {
  const { email, password, given_name, family_name } = req.body;

  // Validate required fields
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  // Basic email validation
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email.match(emailRegex)) {
    return res.status(400).json({ error: 'Please enter a valid email address' });
  }

  // Auth0 configuration
  const AUTH0_DOMAIN = process.env.AUTH0_DOMAIN || 'your-tenant.auth0.com';
  const AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID || 'your-client-id';
  const AUTH0_CLIENT_SECRET = process.env.AUTH0_CLIENT_SECRET || 'your-client-secret';
  const AUTH0_AUDIENCE = process.env.AUTH0_AUDIENCE || '';
  const AUTH0_CONNECTION = process.env.AUTH0_CONNECTION || '';

  try {
    // Get Management API token
    const managementToken = await getManagementApiToken();

    // Create user payload
    const userPayload = {
      email: email.trim(),
      password: password,
      connection: AUTH0_CONNECTION,
      verify_email: false
    };

    // Add optional name fields if provided
    if (given_name) {
      userPayload.given_name = given_name.trim();
    }
    if (family_name) {
      userPayload.family_name = family_name.trim();
    }

    // Create user in Auth0
    await axios.post(`https://${AUTH0_DOMAIN}/api/v2/users`, userPayload, {
      headers: {
        'Authorization': `Bearer ${managementToken}`,
        'Content-Type': 'application/json'
      }
    });

    // Auto-login: Authenticate the newly created user using ROPG
    const loginResponse = await axios.post(`https://${AUTH0_DOMAIN}/oauth/token`, {
      grant_type: 'http://auth0.com/oauth/grant-type/password-realm',
      username: email,
      password: password,
      client_id: AUTH0_CLIENT_ID,
      client_secret: AUTH0_CLIENT_SECRET,
      audience: AUTH0_AUDIENCE || undefined,
      realm: AUTH0_CONNECTION,
      scope: 'openid profile email'
    }, {
      headers: {
        'Content-Type': 'application/json'
      }
    });

    // Return tokens to frontend
    res.json({
      success: true,
      token: loginResponse.data.access_token,
      id_token: loginResponse.data.id_token,
      expires_in: loginResponse.data.expires_in
    });

  } catch (error) {
    const errorData = error.response && error.response.data ? error.response.data : null;
    const errorMessage = errorData || error.message;
    console.error('Auth0 signup error:', errorMessage);

    // Map specific Auth0 errors to user-friendly messages
    let statusCode = error.response && error.response.status ? error.response.status : 500;
    let userMessage = 'Sign-up failed. Please try again.';

    if (errorData) {
      // Check for specific error codes
      if (errorData.statusCode === 409 || errorData.code === 'auth0_idp_error' ||
          (errorData.message && errorData.message.includes('already exists'))) {
        statusCode = 409;
        userMessage = 'Email already registered. Please log in.';
      } else if (errorData.code === 'invalid_password' ||
                 (errorData.message && errorData.message.toLowerCase().includes('password'))) {
        statusCode = 400;
        userMessage = 'Password must be at least 8 characters with uppercase, lowercase, number, and special character';
      } else if (errorData.error_description) {
        userMessage = errorData.error_description;
      } else if (errorData.message) {
        userMessage = errorData.message;
      }
    }

    res.status(statusCode).json({ error: userMessage });
  }
});

//CODE LOGIN
// Login flow with code only(separate Auth0 configuration)
app.post('/api/login/code', async (req, res) => {
  const { screenings_code } = req.body;

  if (!screenings_code) {
    return res.status(400).json({ error: 'Screening Code is required' });
  }

  // Separate Auth0 configuration for code flow - these should be set as environment variables
  const AUTH0_DOMAIN = process.env.AUTH0_DOMAIN || 'your-tenant.auth0.com';
  const AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID || 'your-client-id';
  const AUTH0_CLIENT_SECRET = process.env.AUTH0_CLIENT_SECRET || 'your-client-secret';
  const AUTH0_AUDIENCE = process.env.AUTH0_AUDIENCE || '';
  const AUTH0_CODE_CONNECTION = process.env.AUTH0_CODE_CONNECTION || '';

  try {
    const response = await axios.post(`https://${AUTH0_DOMAIN}/oauth/token`, {
      grant_type: 'http://auth0.com/oauth/grant-type/password-realm',
      username: screenings_code,
      password: "password",
      client_id: AUTH0_CLIENT_ID,
      client_secret: AUTH0_CLIENT_SECRET,
      audience: AUTH0_AUDIENCE || undefined,
      realm: AUTH0_CODE_CONNECTION,
      scope: 'openid profile email'
    }, {
      headers: {
        'Content-Type': 'application/json'
      }
    });

    res.json({
      success: true,
      token: response.data.access_token,
      id_token: response.data.id_token,
      expires_in: response.data.expires_in
    });
  } catch (error) {
    const errorData = error.response && error.response.data ? error.response.data : null;
    const errorMessage = errorData || error.message;
    console.error('Auth0 code login error:', errorMessage);
    
    // Check if MFA is required
    if (errorData && errorData.error === 'mfa_required' && errorData.mfa_token) {
      return res.status(200).json({
        mfa_required: true,
        mfa_token: errorData.mfa_token
      });
    }
    
    const statusCode = error.response && error.response.status ? error.response.status : 500;
    const errorDescription = errorData && errorData.error_description ? errorData.error_description : 'Authentication failed';
    res.status(statusCode).json({
      error: errorDescription
    });
  }
});

// MFA Factors endpoint - checks for enrolled MFA factors
app.post('/api/mfa/factors', async (req, res) => {
  const { mfa_token } = req.body;

  if (!mfa_token) {
    return res.status(400).json({ error: 'MFA token is required' });
  }

  const AUTH0_DOMAIN = process.env.AUTH0_DOMAIN || 'your-tenant.auth0.com';
  const AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID || 'your-client-id';
  const AUTH0_CLIENT_SECRET = process.env.AUTH0_CLIENT_SECRET || 'your-client-secret';

  try {
    // Try to get authenticators - this endpoint may vary by Auth0 configuration
    const response = await axios.post(`https://${AUTH0_DOMAIN}/mfa/authenticators`, {
      mfa_token: mfa_token,
      client_id: AUTH0_CLIENT_ID,
      client_secret: AUTH0_CLIENT_SECRET
    }, {
      headers: {
        'Content-Type': 'application/json'
      }
    });

    res.json({
      success: true,
      factors: response.data.authenticators || response.data || []
    });
  } catch (error) {
    const errorData = error.response && error.response.data ? error.response.data : null;
    const errorMessage = errorData || error.message;
    console.error('Auth0 MFA factors error:', errorMessage);
    
    // Factor check is required - return error if we can't check
    const statusCode = error.response && error.response.status ? error.response.status : 500;
    const errorDescription = errorData && errorData.error_description ? errorData.error_description : 'Failed to retrieve MFA factors';
    res.status(statusCode).json({
      success: false,
      factors: [],
      error: errorDescription
    });
  }
});

// MFA Associate endpoint - initiates enrollment (gets secret/QR code)
app.post('/api/mfa/associate', async (req, res) => {
  const { mfa_token } = req.body;

  if (!mfa_token) {
    return res.status(400).json({ error: 'MFA token is required' });
  }

  const AUTH0_DOMAIN = process.env.AUTH0_DOMAIN || 'your-tenant.auth0.com';
  const AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID || 'your-client-id';
  const AUTH0_CLIENT_SECRET = process.env.AUTH0_CLIENT_SECRET || 'your-client-secret';

  try {
    const response = await axios.post(`https://${AUTH0_DOMAIN}/mfa/associate`, {
      "authenticator_types": ["otp"]
    }, {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${mfa_token}`
      }
    });

    // Log response for debugging
    console.log('Auth0 associate response:', JSON.stringify(response.data, null, 2));

    // Auth0 may return data in different formats
    // It could be an array of authenticators or a single object
    let associateData = response.data;
    
    // If response is an array, get the first OTP authenticator
    if (Array.isArray(associateData)) {
      associateData = associateData.find(a => a.authenticator_type === 'otp' || a.type === 'otp') || associateData[0];
    }
    
    // Handle nested structure (some Auth0 responses nest the data)
    if (associateData && associateData.otp) {
      associateData = associateData.otp;
    }
    
    // Extract barcode_uri - it might be in different fields
    const barcodeUri = associateData.barcode_uri || 
                      associateData.qr_code || 
                      associateData.uri ||
                      associateData.qr_code_uri ||
                      (associateData.barcode && associateData.barcode.uri);
    
    // Generate QR code image as data URI if we have an otpauth:// URL
    let qrCodeDataUri = null;
    if (barcodeUri && barcodeUri.startsWith('otpauth://')) {
      try {
        qrCodeDataUri = await QRCode.toDataURL(barcodeUri, {
          width: 300,
          margin: 2,
          color: {
            dark: '#000000',
            light: '#FFFFFF'
          }
        });
      } catch (qrError) {
        console.error('Error generating QR code:', qrError);
        // Continue without QR code data URI
      }
    } else if (barcodeUri && barcodeUri.startsWith('data:image')) {
      // Already a data URI
      qrCodeDataUri = barcodeUri;
    }
    
    res.json({
      success: true,
      secret: associateData.secret,
      barcode_uri: barcodeUri,
      qr_code_image: qrCodeDataUri, // Generated QR code as data URI
      recovery_codes: associateData.recovery_codes || null
    });
  } catch (error) {
    const errorData = error.response && error.response.data ? error.response.data : null;
    const errorMessage = errorData || error.message;
    console.error('Auth0 MFA associate error:', errorMessage);
    
    // Check if user is already enrolled - this is OK, they can still verify with their code
    if (errorData && errorData.error === 'access_denied' && 
        errorData.error_description && errorData.error_description.includes('already enrolled')) {
      return res.json({
        success: true,
        already_enrolled: true,
        message: 'You are already enrolled. Please enter your OTP code to continue.'
      });
    }
    
    const statusCode = error.response && error.response.status ? error.response.status : 500;
    const errorDescription = errorData && errorData.error_description ? errorData.error_description : 'MFA enrollment failed';
    res.status(statusCode).json({
      error: errorDescription
    });
  }
});

// MFA Associate Confirm endpoint - confirms enrollment with OTP code
app.post('/api/mfa/associate/confirm', async (req, res) => {
  const { mfa_token, otp_code } = req.body;

  if (!mfa_token) {
    return res.status(400).json({ error: 'MFA token is required' });
  }

  if (!otp_code) {
    return res.status(400).json({ error: 'OTP code is required' });
  }

  const AUTH0_DOMAIN = process.env.AUTH0_DOMAIN || 'your-tenant.auth0.com';
  const AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID || 'your-client-id';
  const AUTH0_CLIENT_SECRET = process.env.AUTH0_CLIENT_SECRET || 'your-client-secret';
  const AUTH0_AUDIENCE = process.env.AUTH0_AUDIENCE || '';

  try {
    const response = await axios.post(`https://${AUTH0_DOMAIN}/oauth/token`, {
      grant_type: 'http://auth0.com/oauth/grant-type/mfa-otp',
      client_id: AUTH0_CLIENT_ID,
      mfa_token: mfa_token,
      client_secret: AUTH0_CLIENT_SECRET,
      otp: otp_code,
      audience: AUTH0_AUDIENCE || undefined
    }, {
      headers: {
        'Content-Type': 'application/json'
      }
    });

    // Log response for debugging
    console.log('Auth0 associate confirm response:', JSON.stringify(response.data, null, 2));

    res.json({
      success: true,
      token: response.data.access_token,
      id_token: response.data.id_token,
      expires_in: response.data.expires_in,
      recovery_codes: response.data.recovery_codes || null
    });
  } catch (error) {
    const errorData = error.response && error.response.data ? error.response.data : null;
    const errorMessage = errorData || error.message;
    console.error('Auth0 MFA associate confirm error:', errorMessage);
    const statusCode = error.response && error.response.status ? error.response.status : 500;
    const errorDescription = errorData && errorData.error_description ? errorData.error_description : 'MFA enrollment confirmation failed';
    res.status(statusCode).json({
      error: errorDescription
    });
  }
});

// MFA Challenge endpoint - initiates OTP challenge
app.post('/api/mfa/challenge', async (req, res) => {
  const { mfa_token } = req.body;

  if (!mfa_token) {
    return res.status(400).json({ error: 'MFA token is required' });
  }

  const AUTH0_DOMAIN = process.env.AUTH0_DOMAIN || 'your-tenant.auth0.com';
  const AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID || 'your-client-id';
  const AUTH0_CLIENT_SECRET = process.env.AUTH0_CLIENT_SECRET || 'your-client-secret';

  try {
    const response = await axios.post(`https://${AUTH0_DOMAIN}/mfa/challenge`, {
      mfa_token: mfa_token,
      challenge_type: 'otp',
      client_id: AUTH0_CLIENT_ID,
      client_secret: AUTH0_CLIENT_SECRET
    }, {
      headers: {
        'Content-Type': 'application/json'
      }
    });

    res.json({
      success: true,
      challenge_type: response.data.challenge_type,
      oob_code: response.data.oob_code || null
    });
  } catch (error) {
    const errorData = error.response && error.response.data ? error.response.data : null;
    const errorMessage = errorData || error.message;
    console.error('Auth0 MFA challenge error:', errorMessage);
    
    // Check if association is required
    if (errorData && errorData.error === 'association_required') {
      return res.status(200).json({
        association_required: true,
        error: errorData.error_description || 'MFA factor not associated'
      });
    }
    
    const statusCode = error.response && error.response.status ? error.response.status : 500;
    const errorDescription = errorData && errorData.error_description ? errorData.error_description : 'MFA challenge failed';
    res.status(statusCode).json({
      error: errorDescription
    });
  }
});

// MFA Verify endpoint - verifies OTP code
app.post('/api/mfa/verify', async (req, res) => {
  const { mfa_token, otp_code } = req.body;

  if (!mfa_token) {
    return res.status(400).json({ error: 'MFA token is required' });
  }

  if (!otp_code) {
    return res.status(400).json({ error: 'OTP code is required' });
  }

  const AUTH0_DOMAIN = process.env.AUTH0_DOMAIN || 'your-tenant.auth0.com';
  const AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID || 'your-client-id';
  const AUTH0_CLIENT_SECRET = process.env.AUTH0_CLIENT_SECRET || 'your-client-secret';
  const AUTH0_AUDIENCE = process.env.AUTH0_AUDIENCE || '';

  try {
    // Verify the OTP code
    const verifyResponse = await axios.post(`https://${AUTH0_DOMAIN}/mfa/verify`, {
      mfa_token: mfa_token,
      otp_code: otp_code,
      client_id: AUTH0_CLIENT_ID,
      client_secret: AUTH0_CLIENT_SECRET
    }, {
      headers: {
        'Content-Type': 'application/json'
      }
    });

    // If verification successful, check if tokens are returned directly or need exchange
    if (verifyResponse.data && verifyResponse.data.access_token) {
      // Tokens returned directly
      res.json({
        success: true,
        token: verifyResponse.data.access_token,
        id_token: verifyResponse.data.id_token,
        expires_in: verifyResponse.data.expires_in
      });
    } else if (verifyResponse.data && verifyResponse.data.mfa_token) {
      // Need to exchange mfa_token for tokens
      const tokenResponse = await axios.post(`https://${AUTH0_DOMAIN}/oauth/token`, {
        grant_type: 'http://auth0.com/oauth/grant-type/mfa-otp',
        mfa_token: verifyResponse.data.mfa_token,
        client_id: AUTH0_CLIENT_ID,
        client_secret: AUTH0_CLIENT_SECRET,
        audience: AUTH0_AUDIENCE || undefined
      }, {
        headers: {
          'Content-Type': 'application/json'
        }
      });

      res.json({
        success: true,
        token: tokenResponse.data.access_token,
        id_token: tokenResponse.data.id_token,
        expires_in: tokenResponse.data.expires_in
      });
    } else {
      res.status(400).json({
        error: 'MFA verification failed - invalid response'
      });
    }
  } catch (error) {
    const errorData = error.response && error.response.data ? error.response.data : null;
    const errorMessage = errorData || error.message;
    console.error('Auth0 MFA verify error:', errorMessage);
    const statusCode = error.response && error.response.status ? error.response.status : 500;
    const errorDescription = errorData && errorData.error_description ? errorData.error_description : 'MFA verification failed';
    res.status(statusCode).json({
      error: errorDescription
    });
  }
});

app.post('/api/login/enterprise', (req, res) => {
  res.status(501).json({ error: 'Enterprise login flow not yet implemented' });
});

// OIDC Redirect Login - initiates OIDC authorization flow
app.get('/api/login/oidc', (req, res) => {
  const AUTH0_DOMAIN = process.env.AUTH0_DOMAIN || 'your-tenant.auth0.com';
  const AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID || 'your-client-id';
  const AUTH0_AUDIENCE = process.env.AUTH0_AUDIENCE || '';
  const REDIRECT_URI = `${req.protocol}://${req.get('host')}/api/login/oidc/callback`;
  
  // Generate state for CSRF protection
  const state = require('crypto').randomBytes(32).toString('hex');
  
  // Store state in session or return it to client to verify on callback
  // For simplicity, we'll include it in the redirect and verify on callback
  const authUrl = `https://${AUTH0_DOMAIN}/authorize?` +
    `response_type=code&` +
    `client_id=${encodeURIComponent(AUTH0_CLIENT_ID)}&` +
    `redirect_uri=${encodeURIComponent(REDIRECT_URI)}&` +
    `scope=${encodeURIComponent('openid profile email')}&` +
    `state=${state}&` +
    (AUTH0_AUDIENCE ? `audience=${encodeURIComponent(AUTH0_AUDIENCE)}&` : '');
  
  // Store state in a cookie or return to client
  res.cookie('oidc_state', state, { httpOnly: true, maxAge: 600000 }); // 10 minutes
  res.redirect(authUrl);
});

// OIDC Callback - handles the redirect from Auth0
app.get('/api/login/oidc/callback', async (req, res) => {
  const { code, state, error, error_description } = req.query;
  
  // Verify state matches
  const storedState = req.cookies.oidc_state;
  if (!storedState || storedState !== state) {
    return res.redirect('/?error=invalid_state');
  }
  
  // Clear state cookie
  res.clearCookie('oidc_state');
  
  if (error) {
    return res.redirect(`/?error=${encodeURIComponent(error_description || error)}`);
  }
  
  if (!code) {
    return res.redirect('/?error=no_authorization_code');
  }
  
  const AUTH0_DOMAIN = process.env.AUTH0_DOMAIN || 'your-tenant.auth0.com';
  const AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID || 'your-client-id';
  const AUTH0_CLIENT_SECRET = process.env.AUTH0_CLIENT_SECRET || 'your-client-secret';
  const AUTH0_AUDIENCE = process.env.AUTH0_AUDIENCE || '';
  const REDIRECT_URI = `${req.protocol}://${req.get('host')}/api/login/oidc/callback`;
  
  try {
    // Exchange authorization code for tokens
    const response = await axios.post(`https://${AUTH0_DOMAIN}/oauth/token`, {
      grant_type: 'authorization_code',
      client_id: AUTH0_CLIENT_ID,
      client_secret: AUTH0_CLIENT_SECRET,
      code: code,
      redirect_uri: REDIRECT_URI
    }, {
      headers: {
        'Content-Type': 'application/json'
      }
    });
    
    // Store tokens in a secure way (in this case, we'll pass them via query params to a page that stores them)
    // In production, you'd want to use secure httpOnly cookies or server-side sessions
    const tokens = {
      access_token: response.data.access_token,
      id_token: response.data.id_token,
      expires_in: response.data.expires_in
    };
    
    // Redirect to a page that will store tokens in localStorage and redirect to profile
    const tokensParam = encodeURIComponent(JSON.stringify(tokens));
    res.redirect(`/oidc-callback.html?tokens=${tokensParam}`);
  } catch (error) {
    const errorData = error.response && error.response.data ? error.response.data : null;
    const errorMessage = errorData && errorData.error_description ? errorData.error_description : 'Token exchange failed';
    console.error('OIDC token exchange error:', errorMessage);
    res.redirect(`/?error=${encodeURIComponent(errorMessage)}`);
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

