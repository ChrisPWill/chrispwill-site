# A private app for app.chrispwill.com

Made from the template in chrispwill-site's `platform/templates/app-repo/`.
The app is served at `https://app.chrispwill.com/apps/<appId>` and only
signed-in people granted it get through. Your code receives who they are at
`event.requestContext.authorizer.lambda` (`userId`, `email`, `name`, `appId`).

## Set up a new app repo

1. Copy this folder into a new private repo.
2. In `cdk.json`, set `appId` (lower-case letters, digits, dashes), `appName`
   and `appDescription`. In `package.json`, set `name`.
3. `npm install` (commit the `package-lock.json` it makes, which CI needs), then
   `npx cdk synth` to check it builds.
4. Let the repo deploy: in chrispwill-site, add `"<owner>/<repo>"` to
   `githubAppRepos` in `platform/cdk.json` and merge. Then add the same
   `AWS_PLATFORM_DEPLOY_ROLE_ARN` secret to this repo.
5. Push to `master`. The workflow deploys the app.
6. Grant people access from chrispwill-site's `platform/` folder:
   `npm run access -- grant someone@gmail.com <appId>`.

## Installing it as an app

The three tags in the `<head>` in `src/handler.ts` make it installable; put them
on every page. The icon is generated from the app's name. To use your own, pass
`icon` to `PlatformApp` in `lib/app-stack.ts` and serve that file from the
handler; see the comment in `lib/platform-app.ts`.

Keep `lib/platform-app.ts` in step with the copy in chrispwill-site.
