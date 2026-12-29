# Platform: app.chrispwill.com

The logged-in side of chrispwill.com: an invite-only login service (Google or
passkey, no passwords) and a frame that mini-apps plug into, each with its own
list of who may use it.

## How it works

- **Lambda + API Gateway (HTTP API)** serve `app.chrispwill.com`. One function
  (`auth/`) handles sign-in and renders the pages.
- **DynamoDB** (one table) stores users, the invite list, passkeys, sessions and
  short-lived sign-in steps. Layout is documented in `auth/dynamo-store.ts`.
- **Google sign-in** uses OAuth with PKCE. The first time someone signs in, their
  verified Google email must be on the invite list; after that their Google
  account is linked and the email no longer matters.
- **Passkeys** (WebAuthn) are added from the signed-in page. The relying party
  ID is `chrispwill.com`, so passkeys stay valid if login later moves to another
  subdomain. Changing it means everyone re-adds their passkeys.
- **Sessions** are a random token in a `__Host-session` cookie (Secure,
  HttpOnly, SameSite=Lax, 30 days). Only a hash of it is stored.
- Every POST must carry `Origin: https://app.chrispwill.com`.

## Apps

Every app is served at `https://app.chrispwill.com/apps/<appId>` (and
everything under it) by its own Lambda, in its own CloudFormation stack.

- **Access check:** the platform's authorizer sits in front of every
  `/apps/<appId>` route. It lets a request through only if the session cookie
  is valid and the user has been granted that app. It isn't cached, so signing
  out or revoking takes effect at once. Signed-out requests get a bare 401 or
  403 from API Gateway. Once an app has been opened in a browser, its service
  worker sends those to the sign-in page instead.
- **Who the user is:** the app's handler reads
  `event.requestContext.authorizer.lambda` → `{ userId, email, name, appId }`.
  It never handles cookies or logins itself.
- **Registry:** each app writes `/chrispwill/apps/<appId>` to SSM with its name
  and description. The signed-in page lists the apps you've been granted.
- **Building block:** `lib/platform-app.ts` (`PlatformApp`) does the routing,
  authorizer and registration. It needs only `aws-cdk-lib`, so private repos
  copy it.
- **Links:** an app's root is `/apps/<appId>` with no trailing slash. Use
  absolute paths (`/apps/<appId>/...`) for links and API calls.

### Installing apps (PWA)

Each app installs on its own, with its own name and icon. The login service
serves the parts for every app from `/pwa/` (`auth/pwa.ts`); an app only adds
these to the `<head>` of its pages:

```html
<link rel="manifest" href="/pwa/<appId>/manifest.webmanifest">
<meta name="theme-color" content="#0d111b">
<script src="/pwa/register.js" defer></script>
```

- **Public:** the manifest and icon load without signing in, so an app's name,
  description and icon are visible to anyone who guesses its id.
- **Icon:** generated from the app's first letter. To use your own, pass
  `icon: "icon.png"` to `PlatformApp` and serve that file from your handler; see
  the comment there.
- **Signed out:** the service worker sends a denied page load to sign-in, which
  then returns to the app. `fetch` calls still get the bare 401 or 403, so reload
  the page when you see one.
- **Offline:** nothing is stored. Without a connection you get a short message.
- **CSP:** an app that sets one must allow `script-src`, `worker-src`,
  `manifest-src` and `img-src` from `'self'`.
- **App ids:** avoid one that starts with another's whole id (`pantry` and
  `pantry-list`). Install scope is a prefix match, so the browser would treat
  the longer one's pages as part of the shorter app.
- Tailnet apps such as Capital are on another origin and need their own manifest.

### Private test hosts (Capital)

Capital's source and runtime live in the private personal-apps repository. The
portal's app list includes Capital for users with the corresponding grant even
when the test host is offline or has never been configured. Existing Lambda apps
continue using their original routing.

The test host connects through a private Tailscale Serve HTTPS URL and updates
the standard SSM parameter `/chrispwill/apps/capital` every 30 seconds. Its
registration is JSON with `name`, `description`, `kind: "tailnet"`, `url`
(the exact HTTPS tailnet origin), and a Boolean `healthy`. The registry uses
SSM's modification time, and a heartbeat expires after two minutes. A failing
or expired heartbeat replaces the app link with an unavailable reason. No
request to the private test host is needed to render the portal.

The portal's grant controls visibility. Direct access on the private tailnet is
enforced by Tailscale policy and Capital's separate synthetic test login and
app permissions. A client device must be connected to the tailnet. The host
credential should only be able to update this one parameter. The personal-apps
security and deployment specification contains the host setup and test contract.

### Granting access

```sh
AWS_REGION=eu-west-2 npm run access -- grant someone@gmail.com shopping
AWS_REGION=eu-west-2 npm run access -- grant you@gmail.com '*'     # owner: every app
AWS_REGION=eu-west-2 npm run access -- revoke someone@gmail.com shopping
AWS_REGION=eu-west-2 npm run access -- list someone@gmail.com
```

### An app in this repo

1. Write `apps/<appId>/handler.ts` (see `apps/hello/`).
2. Add a line to `inRepoApps` in `bin/platform.ts`.
3. Merge to `master`. CI deploys it as stack `ChrispwillApp-<appId>`.

### An app in a private repo

Copy `templates/app-repo/` into a new private repo and follow its README. In
short: set `appId` in its `cdk.json`, add the repo to `githubAppRepos` in this
folder's `cdk.json` (which lets its `master` branch use the deploy role), give
it the same `AWS_PLATFORM_DEPLOY_ROLE_ARN` secret, then push. Its source never
needs to be in this repo. Note that the deploy role can deploy any stack in
the account, so only list repos you control.

## Develop

```sh
cd platform
npm ci
npm test            # routes (incl. full passkey ceremonies), authorizer, stacks
npm run typecheck
npx cdk synth       # CloudFormation into cdk.out/
```

## First deploy (once)

You need: AWS credentials on your machine with admin rights, Node 24, access to
Cloudflare DNS for chrispwill.com, and a Google Cloud project.

1. **Bootstrap CDK** in the account and region (skip if already done):
   ```sh
   npx cdk bootstrap aws://<ACCOUNT_ID>/eu-west-2
   ```
2. **Deploy**:
   ```sh
   npx cdk deploy
   ```
   If your account already has a GitHub OIDC provider, add
   `-c githubOidcProviderArn=arn:aws:iam::<ACCOUNT_ID>:oidc-provider/token.actions.githubusercontent.com`.

   The deploy pauses at the certificate. In the AWS console open
   **Certificate Manager (eu-west-2)**, open the pending `app.chrispwill.com`
   certificate and add its validation CNAME in Cloudflare (DNS only, grey
   cloud). The deploy carries on within a few minutes.
3. **Point the domain**: in Cloudflare, add a CNAME `app` → the `DnsTarget`
   output (DNS only, grey cloud).
4. **Google OAuth client**: in Google Cloud Console → APIs & Services →
   Credentials, create an *OAuth client ID* of type *Web application*:
   - Authorised JavaScript origin: `https://app.chrispwill.com`
   - Authorised redirect URI: `https://app.chrispwill.com/auth/google/callback`

   On the OAuth consent screen, scopes `openid`, `email`, `profile` are enough.
   Then store the client in the secret named by the `GoogleSecretName` output:
   ```sh
   aws secretsmanager put-secret-value --region eu-west-2 \
     --secret-id <GoogleSecretName> \
     --secret-string '{"clientId":"…apps.googleusercontent.com","clientSecret":"…"}'
   ```
5. **Invite yourself**:
   ```sh
   AWS_REGION=eu-west-2 npm run invite -- you@gmail.com "Your name"
   ```
6. Open https://app.chrispwill.com, sign in with Google, then press
   **Add a passkey on this device**. Sign out and sign back in with the passkey.
7. **Turn on CI deploys**: copy the `GithubDeployRoleArn` output into a GitHub
   Actions secret named `AWS_PLATFORM_DEPLOY_ROLE_ARN`. From then on, merges to
   `master` that touch `platform/` deploy automatically. Until it is set, the
   deploy job is skipped.

## Inviting family and friends

```sh
AWS_REGION=eu-west-2 npm run invite -- someone@gmail.com "Their name"
```

They sign in with Google the first time and can add a passkey afterwards.
Then grant them apps with `npm run access` (see Apps above).
