# Embedded Auth Application

A basic Node/Express application with multiple Auth0 authentication options, including embedded sign-up.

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

**For "Sign Up" flow (Management API):**
```
AUTH0_MANAGEMENT_CLIENT_ID=your-m2m-client-id
AUTH0_MANAGEMENT_CLIENT_SECRET=your-m2m-client-secret
```

To enable sign-up, you need to create a Machine-to-Machine (M2M) application in Auth0:
1. Go to Auth0 Dashboard → Applications → APIs → Auth0 Management API
2. Click on "Machine to Machine Applications" tab
3. Create a new M2M application or authorize an existing one
4. Grant the following scopes: `create:users`, `read:users`
5. Copy the Client ID and Client Secret to your `.env` file as `AUTH0_MANAGEMENT_CLIENT_ID` and `AUTH0_MANAGEMENT_CLIENT_SECRET`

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

## Authentication Options

1. **Login with Code** - Authorization Code Grant flow with Auth0 (uses separate Auth0 configuration)
2. **Login with Password** - ROPG (Resource Owner Password Grant) flow with Auth0
3. **Login with Enterprise** - Placeholder for custom OIDC IdP flow
4. **Login with Redirect** - OAuth 2.0 Authorization Code flow with redirect to Auth0 hosted login
5. **Sign Up** - Embedded user registration using Auth0 Management API with automatic login

## Features

### Sign Up Flow
The embedded sign-up feature allows users to create accounts directly within the application:
- Collects email, password, first name, and last name
- Creates user account via Auth0 Management API
- Automatically logs the user in after successful registration
- Password validation and error handling
- Client-side password confirmation validation

#### Sign Up Sequence Diagram

```mermaid
sequenceDiagram
    actor User
    participant Frontend as Frontend<br/>(index.html)
    participant Backend as Backend<br/>(server.js)
    participant Auth0Mgmt as Auth0<br/>Management API
    participant Auth0OAuth as Auth0<br/>OAuth Token API
    participant LocalStorage as Browser<br/>localStorage

    User->>Frontend: 1. Click "Sign Up" button
    Frontend->>Frontend: 2. Display signup form
    User->>Frontend: 3. Enter email, password,<br/>confirm password, names
    User->>Frontend: 4. Submit form

    Frontend->>Frontend: 5. Validate passwords match
    alt Passwords don't match
        Frontend-->>User: Show error: "Passwords do not match"
    else Passwords match
        Frontend->>Frontend: Show loading state
        Frontend->>Backend: 6. POST /api/signup<br/>{email, password, given_name, family_name}

        Backend->>Backend: 7. Validate email format<br/>and required fields
        Backend->>Auth0OAuth: 8. Request M2M token<br/>POST /oauth/token<br/>(client_credentials grant)
        Auth0OAuth-->>Backend: 9. Return management_token

        Backend->>Auth0Mgmt: 10. Create user<br/>POST /api/v2/users<br/>{email, password, given_name,<br/>family_name, connection}

        alt User creation fails (duplicate email)
            Auth0Mgmt-->>Backend: Error: User already exists
            Backend-->>Frontend: 409: "Email already registered"
            Frontend-->>User: Show error message
        else User creation fails (weak password)
            Auth0Mgmt-->>Backend: Error: Password strength
            Backend-->>Frontend: 400: "Password requirements not met"
            Frontend-->>User: Show error message
        else User created successfully
            Auth0Mgmt-->>Backend: 11. User created successfully

            Backend->>Auth0OAuth: 12. Auto-login with ROPG<br/>POST /oauth/token<br/>(password-realm grant)<br/>{username: email, password}
            Auth0OAuth-->>Backend: 13. Return tokens<br/>{access_token, id_token, expires_in}

            Backend-->>Frontend: 14. Return tokens<br/>{success: true, token, id_token, expires_in}

            Frontend->>LocalStorage: 15. Store auth_token
            Frontend->>LocalStorage: 16. Store id_token
            Frontend->>LocalStorage: 17. Store expires_in

            Frontend->>Frontend: 18. Redirect to /profile
            Frontend-->>User: 19. Display profile page<br/>with user information
        end
    end
```

**Flow Description:**
1. User clicks "Sign Up" button and fills in the form
2. Frontend validates password confirmation matches
3. Backend validates input and requests Management API token
4. Backend creates user account via Auth0 Management API
5. Backend automatically logs in the new user using ROPG
6. Tokens are returned to frontend and stored in localStorage
7. User is redirected to profile page with immediate access

### MFA Support
The "Login with Code" flow includes comprehensive Multi-Factor Authentication support:
- OTP authenticator enrollment with QR code generation
- MFA challenge and verification
- Factor checking for enrolled authenticators

## Notes

- Each login flow uses its own isolated Auth0 configuration
- The "Login with Password" flow uses the `AUTH0_*` environment variables
- The "Login with Code" flow uses the `AUTH0_CODE_*` environment variables
- The "Sign Up" flow uses the `AUTH0_MANAGEMENT_*` environment variables for Management API access
- The application uses Semantic UI for styling
- All authentication tokens are stored in browser localStorage

