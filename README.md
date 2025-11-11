# Embedded Auth Application

A basic Node/Express application with three Auth0 sign-in options.

## Setup

1. Install dependencies:
```bash
npm install
```

2. Configure Auth0 credentials:
Create a `.env` file in the root directory with your Auth0 credentials.

**For "Login with Password" flow (ROPG):**
```
AUTH0_DOMAIN=your-tenant.auth0.com
AUTH0_CLIENT_ID=your-client-id
AUTH0_CLIENT_SECRET=your-client-secret
AUTH0_AUDIENCE=your-api-audience
AUTH0_CONNECTION=your-connection-name
```

**For "Login with Code" flow (Authorization Code Grant):**
```
AUTH0_CODE_DOMAIN=your-code-tenant.auth0.com
AUTH0_CODE_CLIENT_ID=your-code-client-id
AUTH0_CODE_CLIENT_SECRET=your-code-client-secret
AUTH0_CODE_AUDIENCE=your-code-api-audience
AUTH0_CODE_REDIRECT_URI=http://localhost:3000/callback
```

The application uses `dotenv` to automatically load variables from the `.env` file. Each login flow uses its own separate Auth0 configuration, allowing you to use different Auth0 tenants or clients for different authentication methods.

## Running the Application

Start the server:
```bash
npm start
```

Or directly:
```bash
node server.js
```

The application will be available at `http://localhost:3000`

## Login Options

1. **Login with Code** - Authorization Code Grant flow with Auth0 (uses separate Auth0 configuration)
2. **Login with Password** - ROPG (Resource Owner Password Grant) flow with Auth0
3. **Login with Enterprise** - Placeholder for custom OIDC IdP flow

## Notes

- Each login flow uses its own isolated Auth0 configuration
- The "Login with Password" flow uses the `AUTH0_*` environment variables
- The "Login with Code" flow uses the `AUTH0_CODE_*` environment variables
- The application uses Semantic UI for styling

