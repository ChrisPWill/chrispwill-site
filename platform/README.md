# Platform: app.chrispwill.com

The logged-in side of chrispwill.com. Step 1 is the login service: sign in with
Google or a passkey, invite-only, no passwords. Mini-apps plug in later.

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

## Develop

```sh
cd platform
npm ci
npm test            # routes, including full passkey ceremonies with a software authenticator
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
Per-app access arrives with the app framework in step 3.
